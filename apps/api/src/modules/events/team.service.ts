import { EventRole } from '@prisma/client';
import { Actions, canDetailed } from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { Conflict, Forbidden, NotFound, BadRequest } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';
import { notify } from '../../common/notify';
import { canSeeEvent, loadActor, loadContext } from './events.service';

export class TeamService {
  static async list(actorId: string, eventId: string) {
    const actor = await loadActor(prisma, actorId);
    const ctx = await loadContext(prisma, eventId, actor);
    if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
    if (!ctx.mine && !ctx.isApprover && !ctx.isAdmin) {
      throw new Forbidden('Only the event team can see the team');
    }
    const members = await prisma.eventOrganizer.findMany({
      where: { eventId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { addedAt: 'asc' },
    });
    return members.map((m) => ({
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      addedAt: m.addedAt,
    }));
  }

  static async add(
    actorId: string,
    eventId: string,
    input: { email: string; role: 'COORDINATOR' | 'VOLUNTEER' },
  ) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadContext(tx, eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
      const action =
        input.role === 'COORDINATOR' ? Actions.TEAM_ADD_COORDINATOR : Actions.TEAM_ADD_VOLUNTEER;
      const { allowed, override } = canDetailed(actor, action, ctx.resource);
      if (!allowed) throw new Forbidden('You cannot add team members to this event');

      const target = await tx.user.findUnique({ where: { email: input.email } });
      if (!target || !target.isActive) throw new NotFound('No active user with this email');
      if (ctx.team.some((t) => t.userId === target.id)) {
        throw new Conflict('This user is already on the event team');
      }
      if (ctx.approval?.approverId === target.id) {
        throw new Conflict('The approver cannot join the event team');
      }
      const role = input.role === 'COORDINATOR' ? EventRole.COORDINATOR : EventRole.VOLUNTEER;
      await tx.eventOrganizer.create({
        data: { eventId, userId: target.id, role, addedById: actorId },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'team:add',
        entity: 'Event',
        entityId: eventId,
        meta: { targetUserId: target.id, role, override, asApprover: ctx.isApprover },
      });
      await notify(
        tx,
        [target.id],
        'team:add',
        `You were added to "${ctx.event.title}" as ${role.toLowerCase()}`,
        `/events/${eventId}`,
      );
      return { userId: target.id, name: target.name, email: target.email, role };
    });
  }

  static async remove(actorId: string, eventId: string, targetUserId: string) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadContext(tx, eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
      const member = ctx.team.find((t) => t.userId === targetUserId);
      if (!member) throw new NotFound('This user is not on the event team');
      if (member.role === EventRole.OWNER) {
        throw new BadRequest('An Owner cannot be removed here');
      }
      const isSelf = targetUserId === actorId;
      const action = isSelf
        ? Actions.TEAM_LEAVE
        : member.role === EventRole.COORDINATOR
          ? Actions.TEAM_REMOVE_COORDINATOR
          : Actions.TEAM_REMOVE_VOLUNTEER;
      const { allowed, override } = canDetailed(actor, action, ctx.resource);
      if (!allowed) throw new Forbidden('You cannot remove this team member');

      await tx.eventOrganizer.delete({
        where: { eventId_userId: { eventId, userId: targetUserId } },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: isSelf ? 'team:leave' : 'team:remove',
        entity: 'Event',
        entityId: eventId,
        meta: { targetUserId, role: member.role, override, asApprover: ctx.isApprover },
      });
      if (!isSelf) {
        await notify(
          tx,
          [targetUserId],
          'team:remove',
          `You were removed from the team of "${ctx.event.title}"`,
          `/events/${eventId}`,
        );
      }
      return { message: 'Team member removed' };
    });
  }

  static async changeRole(
    actorId: string,
    eventId: string,
    targetUserId: string,
    newRole: 'COORDINATOR' | 'VOLUNTEER',
  ) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadContext(tx, eventId, actor);
      if (!canSeeEvent(ctx)) throw new NotFound('Event not found');

      const member = ctx.team.find((t) => t.userId === targetUserId);
      if (!member) throw new NotFound('This user is not on the event team');
      if (member.role === EventRole.OWNER) {
        throw new BadRequest('An Owner role cannot be changed here');
      }
      const role = newRole === 'COORDINATOR' ? EventRole.COORDINATOR : EventRole.VOLUNTEER;
      if (member.role === role) throw new Conflict('This member already has that role');

      // Changing a role is a remove of the old role plus an add of the new role.
      const removeAction =
        member.role === EventRole.COORDINATOR
          ? Actions.TEAM_REMOVE_COORDINATOR
          : Actions.TEAM_REMOVE_VOLUNTEER;
      const addAction =
        role === EventRole.COORDINATOR ? Actions.TEAM_ADD_COORDINATOR : Actions.TEAM_ADD_VOLUNTEER;
      const removed = canDetailed(actor, removeAction, ctx.resource);
      const added = canDetailed(actor, addAction, ctx.resource);
      if (!removed.allowed || !added.allowed) {
        throw new Forbidden("You cannot change this member's role");
      }

      await tx.eventOrganizer.update({
        where: { eventId_userId: { eventId, userId: targetUserId } },
        data: { role },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'team:change-role',
        entity: 'Event',
        entityId: eventId,
        meta: {
          targetUserId,
          from: member.role,
          to: role,
          override: removed.override || added.override,
          asApprover: ctx.isApprover,
        },
      });
      await notify(
        tx,
        [targetUserId],
        'team:change-role',
        `Your role in "${ctx.event.title}" is now ${role.toLowerCase()}`,
        `/events/${eventId}`,
      );
      return { userId: targetUserId, role };
    });
  }
}