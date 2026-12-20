import { EventStatus } from '@prisma/client';
import { Actions, can } from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { Conflict, Forbidden, NotFound } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';
import { canSeeEvent, loadActor, loadContext } from '../events/events.service';

export class FeedbackService {
  static async submit(
    actorId: string,
    eventId: string,
    input: { rating: number; comment?: string },
  ) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadContext(tx, eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
      const st = ctx.event.status;
      if (st !== EventStatus.COMPLETED && st !== EventStatus.CERTIFICATES_ISSUED) {
        throw new Conflict('Feedback opens after the event is completed');
      }
      const attended = await tx.attendance.findUnique({
        where: { eventId_userId: { eventId, userId: actorId } },
      });
      if (!can(actor, Actions.FEEDBACK_SUBMIT, { ...ctx.resource, hasAttended: !!attended })) {
        throw new Forbidden('You cannot give feedback for this event');
      }
      const existing = await tx.feedback.findUnique({
        where: { eventId_userId: { eventId, userId: actorId } },
      });
      if (existing) throw new Conflict('You already gave feedback for this event');

      const fb = await tx.feedback.create({
        data: { eventId, userId: actorId, rating: input.rating, comment: input.comment ?? null },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'feedback:submit',
        entity: 'Event',
        entityId: eventId,
      });
      return { id: fb.id, rating: fb.rating };
    });
  }

  static async list(actorId: string, eventId: string) {
    const actor = await loadActor(prisma, actorId);
    const ctx = await loadContext(prisma, eventId, actor);
    if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
    if (!can(actor, Actions.FEEDBACK_VIEW, ctx.resource)) {
      throw new Forbidden('You cannot see the feedback for this event');
    }
    const rows = await prisma.feedback.findMany({
      where: { eventId },
      orderBy: { createdAt: 'asc' },
      select: { rating: true, comment: true, createdAt: true },
    });
    const count = rows.length;
    const average = count === 0 ? null : rows.reduce((s, r) => s + r.rating, 0) / count;
    return { count, average, items: rows };
  }
}