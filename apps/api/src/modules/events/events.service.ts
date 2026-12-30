import { ApprovalDecision, EventRole, EventStatus, Prisma } from '@prisma/client';
import {
  Actions,
  can,
  GlobalRole as SharedGlobalRole,
  type CreateEventInput,
  type UpdateEventInput,
  type EventRole as SharedEventRole,
  type EventStatus as SharedEventStatus,
} from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { BadRequest, Conflict, Forbidden, NotFound } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';
import { notify } from '../../common/notify';

export type Db = Prisma.TransactionClient;
export type Actor = { id: string; roles: SharedGlobalRole[]; canCreateEvents: boolean };

export const PUBLIC_STATUSES: EventStatus[] = [
  EventStatus.PUBLISHED,
  EventStatus.REGISTRATION_CLOSED,
  EventStatus.COMPLETED,
  EventStatus.CERTIFICATES_ISSUED,
  EventStatus.CANCELLED,
];

export async function loadActor(db: Db, actorId: string): Promise<Actor> {
  const u = await db.user.findUnique({ where: { id: actorId } });
  if (!u || !u.isActive) throw new Forbidden('Account not available');
  return {
    id: u.id,
    roles: u.roles as unknown as SharedGlobalRole[],
    canCreateEvents: u.canCreateEvents,
  };
}

export async function loadContext(db: Db, eventId: string, actor: Actor) {
  const event = await db.event.findFirst({ where: { id: eventId, deletedAt: null } });
  if (!event) throw new NotFound('Event not found');
  const team = await db.eventOrganizer.findMany({ where: { eventId } });
  const approval = await db.eventApproval.findFirst({
    where: { eventId },
    orderBy: { createdAt: 'desc' },
  });
  const mine = team.find((t) => t.userId === actor.id);
  const isApprover = approval?.approverId === actor.id;
  const isAdmin = actor.roles.includes(SharedGlobalRole.ADMIN);
  const resource = {
    eventRole: mine ? (mine.role as unknown as SharedEventRole) : undefined,
    isFacultyApprover: isApprover,
    ownerCount: team.filter((t) => t.role === EventRole.OWNER).length,
    eventStatus: event.status as unknown as SharedEventStatus,
    coordinatorsCanAddVolunteers: event.coordinatorsCanAddVolunteers,
    coordinatorsCanManageCertificates: event.coordinatorsCanManageCertificates,
  };
  return { event, team, approval, mine, isApprover, isAdmin, resource };
}

export type Ctx = Awaited<ReturnType<typeof loadContext>>;

export function canSeeEvent(ctx: Ctx): boolean {
  return PUBLIC_STATUSES.includes(ctx.event.status) || !!ctx.mine || ctx.isApprover || ctx.isAdmin;
}

async function loadVisible(db: Db, eventId: string, actor: Actor): Promise<Ctx> {
  const ctx = await loadContext(db, eventId, actor);
  if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
  return ctx;
}

export class EventsService {
  static async create(actorId: string, input: CreateEventInput) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      if (!can(actor, Actions.EVENT_CREATE)) {
        throw new Forbidden('You are not allowed to create events');
      }
      const event = await tx.event.create({
        data: {
          title: input.title,
          description: input.description,
          rules: input.rules,
          conditions: input.conditions,
          poster: input.poster,
          teamEvent: input.teamEvent ?? false,
          minTeamSize: input.minTeamSize,
          maxTeamSize: input.maxTeamSize,
          venue: input.venue,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          registrationDeadline: input.registrationDeadline,
          capacity: input.capacity ?? null,
          points: input.points ?? 0,
          feedbackRequired: input.feedbackRequired ?? false,
          coordinatorsCanAddVolunteers: input.coordinatorsCanAddVolunteers ?? false,
          coordinatorsCanManageCertificates: input.coordinatorsCanManageCertificates ?? false,
          status: EventStatus.DRAFT,
          createdById: actorId,
        },
      });
      await tx.eventOrganizer.create({
        data: { eventId: event.id, userId: actorId, role: EventRole.OWNER, addedById: actorId },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'event:create',
        entity: 'Event',
        entityId: event.id,
        meta: { title: event.title },
      });
      return event;
    });
  }

  static async update(actorId: string, eventId: string, input: UpdateEventInput) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadVisible(tx, eventId, actor);
      if (!can(actor, Actions.EVENT_EDIT, ctx.resource)) {
        throw new Forbidden('You cannot edit this event');
      }
      const ev = ctx.event;
      if (ev.status !== EventStatus.DRAFT && ev.status !== EventStatus.REJECTED) {
        throw new Conflict('Only draft or rejected events can be edited');
      }
      const touchesFlags =
        input.coordinatorsCanAddVolunteers !== undefined ||
        input.coordinatorsCanManageCertificates !== undefined;
      if (touchesFlags && !(ctx.mine?.role === EventRole.OWNER || ctx.isAdmin)) {
        throw new Forbidden('Only the Owner can change coordinator permissions');
      }
      const startsAt = input.startsAt ?? ev.startsAt;
      const endsAt = input.endsAt ?? ev.endsAt;
      const deadline = input.registrationDeadline ?? ev.registrationDeadline;
      if (endsAt.getTime() <= startsAt.getTime()) {
        throw new BadRequest('endsAt must be after startsAt');
      }
      if (deadline.getTime() > startsAt.getTime()) {
        throw new BadRequest('registrationDeadline must be on or before startsAt');
      }
      const data: Prisma.EventUncheckedUpdateInput = { ...input };
      if (ev.status === EventStatus.REJECTED) data.status = EventStatus.DRAFT;
      const updated = await tx.event.update({ where: { id: eventId }, data });
      await writeAuditLog({
        tx,
        actorId,
        action: 'event:edit',
        entity: 'Event',
        entityId: eventId,
        meta: { fields: Object.keys(input) },
      });
      return updated;
    });
  }

    static async submit(actorId: string, eventId: string) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadVisible(tx, eventId, actor);
      if (!can(actor, Actions.EVENT_SUBMIT, ctx.resource)) {
        throw new Forbidden('You cannot submit this event');
      }
      if (ctx.event.status !== EventStatus.DRAFT) {
        throw new Conflict('Only draft events can be submitted');
      }
      if (ctx.approval && ctx.approval.decision !== ApprovalDecision.PENDING) {
        await tx.eventApproval.create({
          data: { eventId, approverId: ctx.approval.approverId, decision: ApprovalDecision.PENDING },
        });
      }
      const updated = await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.PENDING_APPROVAL },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'event:submit',
        entity: 'Event',
        entityId: eventId,
      });
      if (ctx.approval) {
        await notify(tx, [ctx.approval.approverId], 'event:submitted',
          `"${ctx.event.title}" is waiting for your approval`, '/approvals');
      } else {
        const admins = await tx.user.findMany({
          where: { roles: { has: 'ADMIN' }, isActive: true },
          select: { id: true },
        });
        await notify(tx, admins.map((a) => a.id), 'event:needs-approver',
          `"${ctx.event.title}" needs an approver`, `/events/${eventId}/manage`);
      }
      return updated;
    });
  }

  static async assignApprover(actorId: string, eventId: string, approverEmail: string) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadVisible(tx, eventId, actor);
      if (!can(actor, Actions.APPROVER_ASSIGN, ctx.resource)) {
        throw new Forbidden('Only an Admin can assign the approver');
      }
      const st = ctx.event.status;
      if (
        st !== EventStatus.DRAFT &&
        st !== EventStatus.PENDING_APPROVAL &&
        st !== EventStatus.REJECTED
      ) {
        throw new Conflict('The approver can only be changed before the event is published');
      }
      const approver = await tx.user.findUnique({ where: { email: approverEmail } });
      if (!approver || !approver.isActive) throw new NotFound('No active user with this email');
      // Events created by faculty are approved by an Admin.
      const creator = await tx.user.findUnique({ where: { id: ctx.event.createdById } });
      const neededRole = creator?.roles.includes('FACULTY') ? 'ADMIN' : 'FACULTY';
      if (!approver.roles.includes(neededRole)) {
        throw new BadRequest(`The approver of this event must have the ${neededRole} role`);
      }
      if (ctx.team.some((t) => t.userId === approver.id)) {
        throw new Conflict('A team member cannot be the approver of this event');
      }
      if (ctx.approval && ctx.approval.decision === ApprovalDecision.PENDING) {
        await tx.eventApproval.update({
          where: { id: ctx.approval.id },
          data: { approverId: approver.id },
        });
      } else {
        await tx.eventApproval.create({
          data: { eventId, approverId: approver.id, decision: ApprovalDecision.PENDING },
        });
      }
      await writeAuditLog({
        tx,
        actorId,
        action: 'approver:assign',
        entity: 'Event',
        entityId: eventId,
        meta: { approverId: approver.id },
      });
      const waiting = st === EventStatus.PENDING_APPROVAL;
      await notify(tx, [approver.id], 'approver:assign',
        waiting
          ? `"${ctx.event.title}" is waiting for your approval`
          : `You are the approver for "${ctx.event.title}"`,
        waiting ? '/approvals' : `/events/${eventId}/manage`);
      return { eventId, approverId: approver.id, approverEmail: approver.email };
    });
  }

  private static async decide(
    actorId: string,
    eventId: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
  ) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadVisible(tx, eventId, actor);
      const action = decision === 'APPROVED' ? Actions.EVENT_APPROVE : Actions.EVENT_REJECT;
      if (!can(actor, action, ctx.resource)) {
        throw new Forbidden('You cannot decide on this event');
      }
      if (ctx.event.status !== EventStatus.PENDING_APPROVAL) {
        throw new Conflict('This event is not waiting for approval');
      }
      if (!ctx.approval || ctx.approval.decision !== ApprovalDecision.PENDING) {
        throw new Conflict('There is no pending approval for this event');
      }
      await tx.eventApproval.update({
        where: { id: ctx.approval.id },
        data: {
          decision: decision === 'APPROVED' ? ApprovalDecision.APPROVED : ApprovalDecision.REJECTED,
          remarks: remarks ?? null,
          decidedAt: new Date(),
        },
      });
      const updated = await tx.event.update({
        where: { id: eventId },
        data: {
          status: decision === 'APPROVED' ? EventStatus.PUBLISHED : EventStatus.REJECTED,
        },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: decision === 'APPROVED' ? 'event:approve' : 'event:reject',
        entity: 'Event',
        entityId: eventId,
        meta: { remarks: remarks ?? null },
      });
      await notify(
        tx,
        ctx.team.map((t) => t.userId),
        'event:decision',
        `"${ctx.event.title}" was ${decision.toLowerCase()}${remarks ? `: ${remarks}` : ''}`,
        `/events/${eventId}/manage`,
      );
      return updated;
    });
  }

  static approve(actorId: string, eventId: string, remarks?: string) {
    return EventsService.decide(actorId, eventId, 'APPROVED', remarks);
  }

  static reject(actorId: string, eventId: string, remarks: string) {
    return EventsService.decide(actorId, eventId, 'REJECTED', remarks);
  }

  static async cancel(actorId: string, eventId: string) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadVisible(tx, eventId, actor);
      if (!can(actor, Actions.EVENT_CANCEL, ctx.resource)) {
        throw new Forbidden('You cannot cancel this event');
      }
      const st = ctx.event.status;
      if (
        st === EventStatus.COMPLETED ||
        st === EventStatus.CERTIFICATES_ISSUED ||
        st === EventStatus.CANCELLED
      ) {
        throw new Conflict('This event can no longer be cancelled');
      }
      const updated = await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.CANCELLED },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'event:cancel',
        entity: 'Event',
        entityId: eventId,
        meta: { from: st },
      });
      const regs = await tx.registration.findMany({
        where: { eventId, status: { not: 'CANCELLED' } },
      });
      await notify(
        tx,
        [...regs, ...ctx.team].map((r) => r.userId),
        'event:cancelled',
        `"${ctx.event.title}" was cancelled`,
        `/events/${eventId}`,
      );
      return updated;
    });
  }

  static async complete(actorId: string, eventId: string) {
    return prisma.$transaction(async (tx) => {
      const actor = await loadActor(tx, actorId);
      const ctx = await loadVisible(tx, eventId, actor);
      if (!can(actor, Actions.EVENT_COMPLETE, ctx.resource)) {
        throw new Forbidden('You cannot complete this event');
      }
      const st = ctx.event.status;
      if (st !== EventStatus.PUBLISHED && st !== EventStatus.REGISTRATION_CLOSED) {
        throw new Conflict('Only a published event can be completed');
      }
      const updated = await tx.event.update({
        where: { id: eventId },
        data: { status: EventStatus.COMPLETED },
      });
      await writeAuditLog({
        tx,
        actorId,
        action: 'event:complete',
        entity: 'Event',
        entityId: eventId,
      });
      const regs = await tx.registration.findMany({
        where: { eventId, status: 'REGISTERED' },
      });
      await notify(
        tx,
        regs.map((r) => r.userId),
        'event:completed',
        `"${ctx.event.title}" is completed. If you attended, you can now give feedback`,
        `/events/${eventId}`,
      );
      return updated;
    });
  }

  static async getById(actorId: string, eventId: string) {
    const actor = await loadActor(prisma, actorId);
    const ctx = await loadVisible(prisma, eventId, actor);
    const privileged = !!ctx.mine || ctx.isApprover || ctx.isAdmin;
    const approvals = privileged
      ? await prisma.eventApproval.findMany({
          where: { eventId },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    return {
      ...ctx.event,
      myRole: ctx.mine?.role ?? null,
      isApprover: ctx.isApprover,
      approvals,
    };
  }

  static async list(
    actorId: string,
    q: { status?: EventStatus; page: number; limit: number },
  ) {
    const actor = await loadActor(prisma, actorId);
    const isAdmin = actor.roles.includes(SharedGlobalRole.ADMIN);
    const where: Prisma.EventWhereInput = { deletedAt: null };
    if (q.status) where.status = q.status;
    if (!isAdmin) {
      where.OR = [
        { status: { in: PUBLIC_STATUSES } },
        { team: { some: { userId: actorId } } },
        { approvals: { some: { approverId: actorId } } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.event.findMany({
        where,
        orderBy: { startsAt: 'asc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      prisma.event.count({ where }),
    ]);
    return { items, total, page: q.page, limit: q.limit };
  }

  static async listOrganizing(actorId: string) {
    const rows = await prisma.eventOrganizer.findMany({
      where: { userId: actorId, event: { deletedAt: null } },
      include: { event: true },
      orderBy: { event: { startsAt: 'desc' } },
    });
    return rows.map((r) => ({ ...r.event, myRole: r.role }));
  }
    static async approvedByMe(actorId: string) {
    const rows = await prisma.eventApproval.findMany({
      where: {
        approverId: actorId,
        decision: ApprovalDecision.APPROVED,
        event: { deletedAt: null },
      },
      select: {
        event: {
          select: { id: true, title: true, venue: true, startsAt: true, status: true },
        },
      },
      orderBy: { event: { startsAt: 'desc' } },
    });
    return rows.map((r) => r.event);
  }

  static async pendingApprovals(actorId: string) {
    const actor = await loadActor(prisma, actorId);
    const isAdmin = actor.roles.includes(SharedGlobalRole.ADMIN);
    const rows = await prisma.eventApproval.findMany({
      where: {
        decision: ApprovalDecision.PENDING,
        ...(isAdmin ? {} : { approverId: actorId }),
        event: { status: EventStatus.PENDING_APPROVAL, deletedAt: null },
      },
      include: { event: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({ approvalId: r.id, approverId: r.approverId, event: r.event }));
  }
}