import { EventStatus, Prisma, RegistrationStatus } from '@prisma/client';
import { Actions, can } from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { Conflict, Forbidden, NotFound } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';
import { notify } from '../../common/notify';
import { canSeeEvent, loadActor, loadContext } from '../events/events.service';

// Locks the event row so two requests cannot take the last seat together.
async function lockEvent(tx: Prisma.TransactionClient, eventId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
}

export class RegistrationsService {
  static async register(actorId: string, eventId: string) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      await lockEvent(tx, eventId);
      const ctx = await loadContext(tx, eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
      if (!can(actor, Actions.REGISTRATION_CREATE, ctx.resource)) {
        throw new Forbidden('You cannot register for this event (an Owner cannot register for their own event)');
      }
      const ev = ctx.event;
            if (ev.teamEvent) throw new Conflict('This is a team event. Register or cancel as a team.');
      if (ev.status !== EventStatus.PUBLISHED) {
        throw new Conflict('Registration is not open for this event');
      }
      if (new Date() > ev.registrationDeadline) {
        throw new Conflict('The registration deadline has passed');
      }

      const existing = await tx.registration.findUnique({
        where: { eventId_userId: { eventId, userId: actorId } },
      });
      if (existing && existing.status !== RegistrationStatus.CANCELLED) {
        throw new Conflict('You are already registered for this event');
      }

      const taken = await tx.registration.count({
        where: { eventId, status: RegistrationStatus.REGISTERED },
      });
      const full = ev.capacity !== null && taken >= ev.capacity;
      const status = full ? RegistrationStatus.WAITLISTED : RegistrationStatus.REGISTERED;

      const reg = existing
        ? await tx.registration.update({
            where: { id: existing.id },
            data: { status, createdAt: new Date() },
          })
        : await tx.registration.create({ data: { eventId, userId: actorId, status } });

      await writeAuditLog({
        tx,
        actorId,
        action: 'registration:create',
        entity: 'Event',
        entityId: eventId,
        meta: { status },
      });

      await notify(
        tx,
        [actorId],
        'registration:create',
        status === RegistrationStatus.WAITLISTED
          ? `You are on the waitlist for "${ev.title}"`
          : `You are registered for "${ev.title}"`,
        `/events/${eventId}`,
      );

      let waitlistPosition: number | null = null;
      if (status === RegistrationStatus.WAITLISTED) {
        waitlistPosition = await tx.registration.count({
          where: {
            eventId,
            status: RegistrationStatus.WAITLISTED,
            createdAt: { lte: reg.createdAt },
          },
        });
      }
      return { id: reg.id, eventId, status: reg.status, waitlistPosition };
    });
  }

  static async cancel(actorId: string, eventId: string) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      await lockEvent(tx, eventId);
      const ctx = await loadContext(tx, eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
      if (!can(actor, Actions.REGISTRATION_CANCEL, ctx.resource)) {
        throw new Forbidden('You cannot cancel this registration');
      }
      const ev = ctx.event;
            if (ev.teamEvent) throw new Conflict('This is a team event. Register or cancel as a team.');
      if (ev.status !== EventStatus.PUBLISHED && ev.status !== EventStatus.REGISTRATION_CLOSED) {
        throw new Conflict('Registrations can only be cancelled while the event is open');
      }
      if (new Date() >= ev.startsAt) {
        throw new Conflict('The event has already started');
      }

      const reg = await tx.registration.findUnique({
        where: { eventId_userId: { eventId, userId: actorId } },
      });
      if (!reg || reg.status === RegistrationStatus.CANCELLED) {
        throw new NotFound('You are not registered for this event');
      }

      await tx.registration.update({
        where: { id: reg.id },
        data: { status: RegistrationStatus.CANCELLED },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'registration:cancel',
        entity: 'Event',
        entityId: eventId,
        meta: { was: reg.status },
      });

      // A freed seat goes to the first person on the waitlist.
      if (reg.status === RegistrationStatus.REGISTERED) {
        const taken = await tx.registration.count({
          where: { eventId, status: RegistrationStatus.REGISTERED },
        });
        if (ev.capacity === null || taken < ev.capacity) {
          const next = await tx.registration.findFirst({
            where: { eventId, status: RegistrationStatus.WAITLISTED },
            orderBy: { createdAt: 'asc' },
          });
          if (next) {
            await tx.registration.update({
              where: { id: next.id },
              data: { status: RegistrationStatus.REGISTERED },
            });
            await notify(
              tx,
              [next.userId],
              'registration:promoted',
              `A seat opened. You are now registered for "${ev.title}"`,
              `/events/${eventId}`,
            );
            await writeAuditLog({
              tx,
              actorId,
              action: 'registration:promote',
              entity: 'Event',
              entityId: eventId,
              meta: { userId: next.userId },
            });
          }
        }
      }
      return { message: 'Registration cancelled' };
    });
  }

  static async list(actorId: string, eventId: string) {
    const actor = await loadActor(prisma, actorId);
    const ctx = await loadContext(prisma, eventId, actor);
    if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
    if (!can(actor, Actions.REGISTRATION_LIST, ctx.resource)) {
      throw new Forbidden('You cannot see the registrations of this event');
    }
    const rows = await prisma.registration.findMany({
      where: { eventId, status: { not: RegistrationStatus.CANCELLED } },
      include: { user: { select: { id: true, name: true, email: true, rollNo: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const items = rows.map((r) => ({
      userId: r.userId,
      name: r.user.name,
      email: r.user.email,
      rollNo: r.user.rollNo,
      status: r.status,
      registeredAt: r.createdAt,
    }));
    return {
      capacity: ctx.event.capacity,
      registeredCount: items.filter((i) => i.status === RegistrationStatus.REGISTERED).length,
      waitlistedCount: items.filter((i) => i.status === RegistrationStatus.WAITLISTED).length,
      items,
    };
  }
  static async exportCsv(actorId: string, eventId: string) {
    const actor = await loadActor(prisma, actorId);
    const ctx = await loadContext(prisma, eventId, actor);
    if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
    if (!can(actor, Actions.REGISTRATION_EXPORT, ctx.resource)) {
      throw new Forbidden('You cannot export the registrations of this event');
    }
    const [regs, attendance] = await Promise.all([
      prisma.registration.findMany({
        where: { eventId, status: { not: RegistrationStatus.CANCELLED } },
        include: { user: { select: { name: true, email: true, rollNo: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.attendance.findMany({ where: { eventId } }),
    ]);
    const present = new Set(attendance.map((a) => a.userId));

    // Stops Excel from running a cell as a formula.
    const cell = (value: string) => {
      const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = [
      ['Name', 'Email', 'Roll No', 'Status', 'Present'],
      ...regs.map((r) => [
        r.user.name,
        r.user.email,
        r.user.rollNo ?? '',
        r.status,
        present.has(r.userId) ? 'Yes' : 'No',
      ]),
    ];
    return rows.map((row) => row.map(cell).join(',')).join('\r\n');
  }
  static async mine(actorId: string) {
    const rows = await prisma.registration.findMany({
      where: { userId: actorId, status: { not: RegistrationStatus.CANCELLED } },
      include: {
        event: {
          select: {
            id: true,
            title: true,
            venue: true,
            startsAt: true,
            endsAt: true,
            status: true,
          },
        },
      },
      orderBy: { event: { startsAt: 'asc' } },
    });
    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        status: r.status,
        registeredAt: r.createdAt,
        event: r.event,
        waitlistPosition:
          r.status === RegistrationStatus.WAITLISTED
            ? await prisma.registration.count({
                where: {
                  eventId: r.eventId,
                  status: RegistrationStatus.WAITLISTED,
                  createdAt: { lte: r.createdAt },
                },
              })
            : null,
      })),
    );
  }
}