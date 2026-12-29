import { EventStatus, Prisma, RegistrationStatus } from '@prisma/client';
import { Actions, can } from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { BadRequest, Conflict, Forbidden, NotFound } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';
import { notify } from '../../common/notify';
import { canSeeEvent, loadActor, loadContext } from '../events/events.service';

type Tx = Prisma.TransactionClient;

// Locks the event, then checks that registration is still open.
async function openTeamEvent(tx: Tx, eventId: string) {
  await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
  const ev = await tx.event.findFirst({ where: { id: eventId, deletedAt: null } });
  if (!ev || !ev.teamEvent) throw new NotFound('Team event not found');
  if (ev.status !== EventStatus.PUBLISHED || new Date() > ev.registrationDeadline) {
    throw new Conflict('Registration is not open for this event');
  }
  return ev;
}

export const TeamRegistrationService = {
  async create(leaderId: string, eventId: string, name: string, emails: string[]) {
    return prisma.$transaction(async (tx) => {
      const ev = await openTeamEvent(tx, eventId);
      const found = await tx.user.findMany({ where: { email: { in: emails }, isActive: true } });
      const missing = emails.filter((e) => !found.some((u) => u.email === e));
      if (missing.length) throw new BadRequest(`No account for: ${missing.join(', ')}`);

      const ids = Array.from(new Set([leaderId, ...found.map((u) => u.id)]));
      if (ids.length < (ev.minTeamSize ?? 2) || ids.length > (ev.maxTeamSize ?? 20)) {
        throw new BadRequest(`A team needs ${ev.minTeamSize} to ${ev.maxTeamSize} people, including you`);
      }
      for (const id of ids) {
        const actor = await loadActor(tx, id);
        const ctx = await loadContext(tx, eventId, actor);
        if (!canSeeEvent(ctx) || !can(actor, Actions.REGISTRATION_CREATE, ctx.resource)) {
          throw new Forbidden('One of these people cannot register for this event');
        }
      }
      const busy = await tx.teamMember.findFirst({
        where: { userId: { in: ids }, status: { not: 'DECLINED' }, team: { eventId } },
      });
      if (busy) throw new Conflict('Someone in this list is already in a team for this event');
      if (await tx.team.findFirst({ where: { eventId, name } })) {
        throw new Conflict('This team name is already taken');
      }

      const team = await tx.team.create({
        data: {
          eventId,
          name,
          leaderId,
          members: {
            create: ids.map((userId) => ({
              userId,
              status: userId === leaderId ? 'APPROVED' : 'PENDING',
            })),
          },
        },
      });
      await writeAuditLog({ tx, actorId: leaderId, action: 'team-registration:create', entity: 'Event', entityId: eventId });
      await notify(tx, ids.filter((id) => id !== leaderId), 'team:invite',
        `You are invited to team "${name}" for "${ev.title}". Please approve.`, '/my-team');
      return { id: team.id };
    });
  },

  async respond(userId: string, teamId: string, accept: boolean) {
    return prisma.$transaction(async (tx) => {
      const team = await tx.team.findUnique({ where: { id: teamId }, include: { members: true } });
      const member = team?.members.find((m) => m.userId === userId);
      if (!team || !member) throw new NotFound('Invitation not found');
      const ev = await openTeamEvent(tx, team.eventId);

      const changed = await tx.teamMember.updateMany({
        where: { id: member.id, status: 'PENDING' },
        data: { status: accept ? 'APPROVED' : 'DECLINED' },
      });
      if (changed.count !== 1) throw new Conflict('You have already answered this invitation');
      await writeAuditLog({ tx, actorId: userId, action: accept ? 'team-registration:approve' : 'team-registration:decline', entity: 'Event', entityId: ev.id });

      if (!accept) {
        await notify(tx, [team.leaderId], 'team:decline',
          `A member declined team "${team.name}" for "${ev.title}"`, '/my-team');
        return;
      }
      const members = await tx.teamMember.findMany({ where: { teamId } });
      if (members.some((m) => m.status !== 'APPROVED')) return;

      const taken = await tx.registration.count({
        where: { eventId: ev.id, status: RegistrationStatus.REGISTERED },
      });
      if (ev.capacity !== null && taken + members.length > ev.capacity) {
        throw new Conflict('There are not enough seats left for this team');
      }
      for (const m of members) {
        await tx.registration.upsert({
          where: { eventId_userId: { eventId: ev.id, userId: m.userId } },
          create: { eventId: ev.id, userId: m.userId, status: RegistrationStatus.REGISTERED },
          update: { status: RegistrationStatus.REGISTERED, createdAt: new Date() },
        });
      }
      await notify(tx, members.map((m) => m.userId), 'team:confirmed',
        `Team "${team.name}" is registered for "${ev.title}"`, `/events/${ev.id}`);
    });
  },

  async cancel(userId: string, teamId: string) {
    return prisma.$transaction(async (tx) => {
      const team = await tx.team.findUnique({ where: { id: teamId }, include: { members: true } });
      if (!team || team.leaderId !== userId) throw new NotFound('Only the leader can cancel a team');
      const ev = await tx.event.findUniqueOrThrow({ where: { id: team.eventId } });
      const open = ev.status === EventStatus.PUBLISHED || ev.status === EventStatus.REGISTRATION_CLOSED;
      if (!open || new Date() >= ev.startsAt) throw new Conflict('This team can no longer be cancelled');

      const ids = team.members.map((m) => m.userId);
      // Declined members may have joined another team, so leave their registration alone.
      const active = team.members.filter((m) => m.status !== 'DECLINED').map((m) => m.userId);
      await tx.registration.updateMany({
        where: { eventId: ev.id, userId: { in: active } },
        data: { status: RegistrationStatus.CANCELLED },
      });
      await tx.team.delete({ where: { id: teamId } });
      await writeAuditLog({ tx, actorId: userId, action: 'team-registration:cancel', entity: 'Event', entityId: ev.id });
      await notify(tx, ids, 'team:cancelled',
        `Team "${team.name}" for "${ev.title}" was cancelled`, `/events/${ev.id}`);
    });
  },

  async mine(userId: string) {
    const teams = await prisma.team.findMany({
      where: { members: { some: { userId } } },
      include: { members: true },
      orderBy: { createdAt: 'desc' },
    });
    const users = await prisma.user.findMany({
      where: { id: { in: teams.flatMap((t) => t.members.map((m) => m.userId)) } },
      select: { id: true, name: true },
    });
    const events = await prisma.event.findMany({
      where: { id: { in: teams.map((t) => t.eventId) } },
      select: { id: true, title: true },
    });
    return teams.map((t) => ({
      id: t.id,
      name: t.name,
      eventId: t.eventId,
      eventTitle: events.find((e) => e.id === t.eventId)?.title ?? '',
      isLeader: t.leaderId === userId,
      myStatus: t.members.find((m) => m.userId === userId)!.status,
      members: t.members.map((m) => ({
        name: users.find((u) => u.id === m.userId)?.name ?? '',
        status: m.status,
        leader: m.userId === t.leaderId,
      })),
    }));
  },
};