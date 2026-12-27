import { randomBytes } from 'crypto';
import {
  CertificateStatus,
  CertificateType,
  EventRole,
  EventStatus,
} from '@prisma/client';
import { Actions, can } from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import logger from '../../common/logger';
import { BadRequest, Conflict, Forbidden, NotFound } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';
import { canSeeEvent, loadActor, loadContext } from '../events/events.service';
import {
  readCertificate,
  renderCertificate,
  storeCertificate,
  readTemplate,
  saveTemplate,
  removeCertificate,
} from '../../integrations/pdf';
import { notify } from '../../common/notify';

const newCode = () => randomBytes(12).toString('base64url'); // 16 characters

// Makes the PDFs that do not exist yet. Safe to run many times.
export async function renderPending(eventId: string): Promise<void> {
  const certs = await prisma.certificate.findMany({
    where: { eventId, status: CertificateStatus.ISSUED, pdfKey: null },
    include: {
      user: { select: { name: true } },
      event: { select: { title: true, startsAt: true, venue: true } },
    },
  });
  for (const c of certs) {
    const buf = await renderCertificate({
      eventId,
      code: c.code,
      type: c.type,
      name: c.user.name,
      eventTitle: c.event.title,
      eventDate: c.event.startsAt,
      venue: c.event.venue,
    });
    await storeCertificate(c.code, buf);
    await prisma.certificate.updateMany({
      where: { id: c.id, code: c.code },
      data: { pdfKey: `${c.code}.pdf` },
    });
  }
}

function kick(eventId: string): void {
  setImmediate(() => {
    renderPending(eventId).catch((err) =>
      logger.error({ err }, 'certificate rendering failed'),
    );
  });
}

export class CertificatesService {
  static async generate(actorId: string, eventId: string, winnerEmails: string[] = []) {
    const result = await prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadContext(tx, eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
      if (!can(actor, Actions.CERTIFICATE_GENERATE, ctx.resource)) {
        throw new Forbidden('You cannot generate certificates for this event');
      }
      const st = ctx.event.status;
      if (st !== EventStatus.COMPLETED && st !== EventStatus.CERTIFICATES_ISSUED) {
        throw new Conflict('Complete the event before generating certificates');
      }

      const teamIds = new Set(ctx.team.map((t) => t.userId));
      const attended = await tx.attendance.findMany({
        where: { eventId },
        select: { userId: true },
      });
      const items: { userId: string; type: CertificateType }[] = [];
      for (const a of attended) {
        if (!teamIds.has(a.userId)) {
          items.push({ userId: a.userId, type: CertificateType.PARTICIPANT });
        }
      }
      for (const t of ctx.team) {
        items.push({
          userId: t.userId,
          type: t.role === EventRole.VOLUNTEER ? CertificateType.VOLUNTEER : CertificateType.ORGANIZER,
        });
      }

      const emails = Array.from(new Set(winnerEmails));
      if (emails.length > 0) {
        const users = await tx.user.findMany({
          where: { email: { in: emails } },
          select: { id: true, email: true },
        });
        const attendedIds = new Set(attended.map((a) => a.userId));
        const bad = emails.filter((e) => {
          const u = users.find((x) => x.email === e);
          return !u || !attendedIds.has(u.id);
        });
        if (bad.length > 0) {
          throw new BadRequest(`These winners did not attend this event: ${bad.join(', ')}`);
        }
        for (const u of users) items.push({ userId: u.id, type: CertificateType.WINNER });
      }

      if (items.length === 0) {
        throw new BadRequest('No one attended this event, so there is nothing to generate');
      }
      // Remember who already has a certificate, so they are not told twice.
      const had = await tx.certificate.findMany({
        where: { eventId },
        select: { userId: true, type: true },
      });
      const hadKeys = new Set(had.map((c) => `${c.userId}:${c.type}`));
      const newUserIds = items
        .filter((i) => !hadKeys.has(`${i.userId}:${i.type}`))
        .map((i) => i.userId);
      const created = await tx.certificate.createMany({
        data: items.map((i) => ({
          eventId,
          userId: i.userId,
          type: i.type,
          code: newCode(),
          issuedById: actorId,
        })),
        skipDuplicates: true,
      });
      if (st === EventStatus.COMPLETED) {
        await tx.event.update({
          where: { id: eventId },
          data: { status: EventStatus.CERTIFICATES_ISSUED },
        });
      }
      await writeAuditLog({
        tx,
        actorId,
        action: 'certificate:generate',
        entity: 'Event',
        entityId: eventId,
        meta: { created: created.count, total: items.length },
      });
      await notify(tx, newUserIds, 'certificate:generate',
        `Your certificate for "${ctx.event.title}" is ready`, '/certificates');
      return { created: created.count, total: items.length, skipped: items.length - created.count };
    });
    kick(eventId);
    return result;
  }

  private static async assertCanDesign(actorId: string, eventId: string) {
    const actor = await loadActor(prisma, actorId);
    const ctx = await loadContext(prisma, eventId, actor);
    if (!can(actor, Actions.CERTIFICATE_GENERATE, ctx.resource)) {
      throw new Forbidden('You cannot change the certificate design');
    }
  }

  static async getBackground(actorId: string, eventId: string) {
    await CertificatesService.assertCanDesign(actorId, eventId);
    const data = await readTemplate(eventId);
    return { image: data ? `data:image/jpeg;base64,${data.toString('base64')}` : null };
  }

  static async setBackground(actorId: string, eventId: string, image: unknown) {
    await CertificatesService.assertCanDesign(actorId, eventId);
    const prefix = 'data:image/jpeg;base64,';
    let data: Buffer | null = null;
    if (image !== null) {
      if (typeof image !== 'string' || !image.startsWith(prefix)) {
        throw new BadRequest('Upload a JPG or PNG image');
      }
      data = Buffer.from(image.slice(prefix.length), 'base64');
    }
    await saveTemplate(eventId, data);
    // Old PDFs use the old design, so they are made again on the next download.
    const certs = await prisma.certificate.findMany({ where: { eventId }, select: { code: true } });
    await Promise.all(certs.map((c) => removeCertificate(c.code)));
  }

  static async listForEvent(actorId: string, eventId: string) {
    const actor = await loadActor(prisma, actorId);
    const ctx = await loadContext(prisma, eventId, actor);
    if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
    if (!can(actor, Actions.CERTIFICATE_GENERATE, ctx.resource)) {
      throw new Forbidden('You cannot see the certificates of this event');
    }
    const rows = await prisma.certificate.findMany({
      where: { eventId },
      include: { user: { select: { name: true, email: true } } },
      orderBy: [{ type: 'asc' }, { issuedAt: 'asc' }],
    });
    return rows.map((c) => ({
      id: c.id,
      code: c.code,
      type: c.type,
      status: c.status,
      name: c.user.name,
      email: c.user.email,
      issuedAt: c.issuedAt,
      revokedAt: c.revokedAt,
      revokeReason: c.revokeReason,
      pdfReady: c.pdfKey !== null,
    }));
  }

  static async revoke(actorId: string, certId: string, reason: string) {
    return prisma.$transaction(async (tx) => {
      const cert = await tx.certificate.findUnique({ where: { id: certId } });
      if (!cert) throw new NotFound('Certificate not found');
      const actor = await loadActor(tx, actorId);
      const ctx = await loadContext(tx, cert.eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Certificate not found');
      if (!can(actor, Actions.CERTIFICATE_REVOKE, ctx.resource)) {
        throw new Forbidden('You cannot revoke this certificate');
      }
      if (cert.status === CertificateStatus.REVOKED) {
        throw new Conflict('This certificate is already revoked');
      }
      const updated = await tx.certificate.update({
        where: { id: certId },
        data: { status: CertificateStatus.REVOKED, revokedAt: new Date(), revokeReason: reason },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'certificate:revoke',
        entity: 'Certificate',
        entityId: certId,
        meta: { reason, type: cert.type, userId: cert.userId },
      });
      await notify(tx, [cert.userId], 'certificate:revoke',
        `Your certificate for "${ctx.event.title}" was revoked: ${reason}`, '/certificates');
      return { id: updated.id, status: updated.status };
    });
  }

  static async reissue(actorId: string, certId: string) {
    const result = await prisma.$transaction(async (tx) => {
      const cert = await tx.certificate.findUnique({ where: { id: certId } });
      if (!cert) throw new NotFound('Certificate not found');
      const actor = await loadActor(tx, actorId);
      const ctx = await loadContext(tx, cert.eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Certificate not found');
      if (!can(actor, Actions.CERTIFICATE_REISSUE, ctx.resource)) {
        throw new Forbidden('You cannot reissue this certificate');
      }
      if (cert.status !== CertificateStatus.REVOKED) {
        throw new Conflict('Only a revoked certificate can be reissued');
      }
      const updated = await tx.certificate.update({
        where: { id: certId },
        data: {
          code: newCode(),
          status: CertificateStatus.ISSUED,
          revokedAt: null,
          revokeReason: null,
          pdfKey: null,
          issuedAt: new Date(),
          issuedById: actorId,
        },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'certificate:reissue',
        entity: 'Certificate',
        entityId: certId,
        meta: { type: cert.type, userId: cert.userId },
      });
      await notify(tx, [cert.userId], 'certificate:reissue',
        `Your certificate for "${ctx.event.title}" was reissued`, '/certificates');
      return { id: updated.id, code: updated.code, status: updated.status, eventId: cert.eventId };
    });
    kick(result.eventId);
    return { id: result.id, code: result.code, status: result.status };
  }

  static async mine(actorId: string) {
    const rows = await prisma.certificate.findMany({
      where: { userId: actorId },
      include: {
        event: { select: { id: true, title: true, startsAt: true, feedbackRequired: true } },
      },
      orderBy: { issuedAt: 'desc' },
    });
    const fb = await prisma.feedback.findMany({
      where: { userId: actorId, eventId: { in: rows.map((r) => r.eventId) } },
      select: { eventId: true },
    });
    const done = new Set(fb.map((f) => f.eventId));
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      type: r.type,
      status: r.status,
      issuedAt: r.issuedAt,
      revokedAt: r.revokedAt,
      event: { id: r.event.id, title: r.event.title, startsAt: r.event.startsAt },
      feedbackNeeded:
        r.event.feedbackRequired &&
        r.type === CertificateType.PARTICIPANT &&
        r.status === CertificateStatus.ISSUED &&
        !done.has(r.eventId),
    }));
  }

  static async download(actorId: string, certId: string) {
    const cert = await prisma.certificate.findUnique({
      where: { id: certId },
      include: {
        user: { select: { name: true } },
        event: { select: { title: true, startsAt: true, venue: true, feedbackRequired: true } },
      },
    });
    const actor = await loadActor(prisma, actorId);
    const own = !!cert && cert.userId === actorId;
    if (!cert || !can(actor, Actions.CERTIFICATE_DOWNLOAD, { isOwnCertificate: own })) {
      throw new NotFound('Certificate not found');
    }
    if (cert.status === CertificateStatus.REVOKED) {
      throw new Conflict('This certificate has been revoked', 'CERTIFICATE_REVOKED');
    }
    if (cert.event.feedbackRequired && cert.type === CertificateType.PARTICIPANT) {
      const fb = await prisma.feedback.findUnique({
        where: { eventId_userId: { eventId: cert.eventId, userId: actorId } },
      });
      if (!fb) {
        throw new Forbidden('Please submit feedback to download this certificate', 'FEEDBACK_REQUIRED');
      }
    }
    let buffer = await readCertificate(cert.code);
    if (!buffer) {
      buffer = await renderCertificate({
        eventId: cert.eventId,
        code: cert.code,
        type: cert.type,
        name: cert.user.name,
        eventTitle: cert.event.title,
        eventDate: cert.event.startsAt,
        venue: cert.event.venue,
      });
      await storeCertificate(cert.code, buffer);
      await prisma.certificate.updateMany({
        where: { id: cert.id, code: cert.code },
        data: { pdfKey: `${cert.code}.pdf` },
      });
    }
    return { buffer, filename: `certificate-${cert.type.toLowerCase()}-${cert.code}.pdf` };
  }

  // Public. Only safe fields are returned.
  static async verify(code: string) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(code)) throw new NotFound('Certificate not found');
    const cert = await prisma.certificate.findUnique({
      where: { code },
      include: {
        user: { select: { name: true } },
        event: { select: { title: true, startsAt: true } },
      },
    });
    if (!cert) throw new NotFound('Certificate not found');
    return {
      valid: cert.status === CertificateStatus.ISSUED,
      status: cert.status,
      name: cert.user.name,
      event: cert.event.title,
      date: cert.event.startsAt,
      type: cert.type,
    };
  }
}