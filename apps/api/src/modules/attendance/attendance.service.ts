import { AttendanceSource, EventStatus, RegistrationStatus } from '@prisma/client';
import { Actions, can } from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { BadRequest, Conflict, Forbidden, NotFound } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';
import { canSeeEvent, loadActor, loadContext, type Db } from '../events/events.service';
import {
  makeEventToken,
  makeUserToken,
  secondsLeftInWindow,
  verifyEventToken,
  verifyUserToken,
} from '../../integrations/qr';
import { hasFormulaStart, parseCsv } from './csv';

const OPEN: EventStatus[] = [EventStatus.PUBLISHED, EventStatus.REGISTRATION_CLOSED];
const MARKABLE: EventStatus[] = [
  EventStatus.PUBLISHED,
  EventStatus.REGISTRATION_CLOSED,
  EventStatus.COMPLETED,
];
const MAX_ROWS = 5000;
const WINDOW_MS = 30 * 60 * 1000;

type EventLike = { status: EventStatus; startsAt: Date; endsAt: Date };

async function context(db: Db, actorId: string, eventId: string) {
  const actor = await loadActor(db, actorId);
  const ctx = await loadContext(db, eventId, actor);
  if (!canSeeEvent(ctx)) throw new NotFound('Event not found');
  return { actor, ctx };
}

// QR check-in: event must be open and the time must be inside the check-in window.
function requireOpen(ev: EventLike): void {
  if (!OPEN.includes(ev.status)) {
    throw new Conflict('Check-in is not open for this event');
  }
  const now = Date.now();
  if (now < ev.startsAt.getTime() - WINDOW_MS || now > ev.endsAt.getTime() + WINDOW_MS) {
    throw new Conflict('Check-in opens 30 minutes before the event starts and closes 30 minutes after it ends');
  }
}

// CSV and manual edits are also allowed after the event is completed.
function requireMarkable(ev: EventLike): void {
  if (!MARKABLE.includes(ev.status)) {
    throw new Conflict('Attendance cannot be changed for this event right now');
  }
}

// Creates attendance rows. Rows that already exist are skipped, so repeats are safe.
async function markMany(
  db: Db,
  eventId: string,
  userIds: string[],
  source: AttendanceSource,
  markedById: string,
): Promise<number> {
  if (userIds.length === 0) return 0;
  const res = await db.attendance.createMany({
    data: userIds.map((userId) => ({ eventId, userId, source, markedById })),
    skipDuplicates: true,
  });
  return res.count;
}

type RowError = { row: number; message: string };
type ValidRow = { row: number; userId: string; name: string; email: string; alreadyPresent: boolean };

async function analyze(db: Db, eventId: string, csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) {
    throw new BadRequest('The file needs a header row and at least one data row');
  }
  if (rows.length - 1 > MAX_ROWS) {
    throw new BadRequest(`Too many rows (maximum ${MAX_ROWS})`);
  }
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s_]/g, ''));
  const emailIdx = header.indexOf('email');
  const rollIdx = header.indexOf('rollno');
  if (emailIdx < 0 && rollIdx < 0) {
    throw new BadRequest('The header row must have an "email" or a "rollNo" column');
  }

  const regs = await db.registration.findMany({
    where: { eventId, status: RegistrationStatus.REGISTERED },
    include: { user: { select: { id: true, name: true, email: true, rollNo: true } } },
  });
  const byEmail = new Map<string, (typeof regs)[number]['user']>();
  const byRoll = new Map<string, (typeof regs)[number]['user']>();
  for (const r of regs) {
    byEmail.set(r.user.email.toLowerCase(), r.user);
    if (r.user.rollNo) byRoll.set(r.user.rollNo.toLowerCase(), r.user);
  }
  const present = new Set(
    (await db.attendance.findMany({ where: { eventId }, select: { userId: true } })).map(
      (a) => a.userId,
    ),
  );

  const valid: ValidRow[] = [];
  const errors: RowError[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const rowNo = i + 1; // row number as seen in a spreadsheet (header is row 1)

    if (cells.some((c) => hasFormulaStart(c))) {
      errors.push({ row: rowNo, message: 'Rejected: a cell starts with = + - or @ (formula injection)' });
      continue;
    }
    const emailVal = emailIdx >= 0 ? (cells[emailIdx] ?? '').trim().toLowerCase() : '';
    const rollVal = rollIdx >= 0 ? (cells[rollIdx] ?? '').trim().toLowerCase() : '';
    if (!emailVal && !rollVal) {
      errors.push({ row: rowNo, message: 'No email or rollNo in this row' });
      continue;
    }
    const user = (emailVal && byEmail.get(emailVal)) || (rollVal && byRoll.get(rollVal)) || null;
    if (!user) {
      errors.push({ row: rowNo, message: 'Not registered for this event (or unknown user)' });
      continue;
    }
    if (seen.has(user.id)) {
      errors.push({ row: rowNo, message: 'Duplicate row for the same student' });
      continue;
    }
    seen.add(user.id);
    valid.push({
      row: rowNo,
      userId: user.id,
      name: user.name,
      email: user.email,
      alreadyPresent: present.has(user.id),
    });
  }

  return { totalRows: rows.length - 1, valid, errors };
}

export class AttendanceService {
  // Organizer screen: a token that rotates every 30 seconds.
  static async eventToken(actorId: string, eventId: string) {
    const { actor, ctx } = await context(prisma, actorId, eventId);
    if (!can(actor, Actions.ATTENDANCE_CHECKIN, ctx.resource)) {
      throw new Forbidden('You cannot show the check-in code for this event');
    }
    requireOpen(ctx.event);
    return { token: makeEventToken(eventId), expiresInSeconds: secondsLeftInWindow() };
  }

  // Student scans the organizer's screen.
  static async selfCheckin(actorId: string, eventId: string, token: string) {
    return prisma.$transaction(async (tx) => {
      const { ctx } = await context(tx, actorId, eventId);
      requireOpen(ctx.event);
      if (!verifyEventToken(eventId, token)) {
        throw new BadRequest('This code is invalid or has expired. Scan the screen again.');
      }
      const reg = await tx.registration.findUnique({
        where: { eventId_userId: { eventId, userId: actorId } },
      });
      if (!reg || reg.status !== RegistrationStatus.REGISTERED) {
        throw new Forbidden('You are not registered for this event');
      }
      const created = await markMany(tx, eventId, [actorId], AttendanceSource.QR, actorId);
      if (created > 0) {
        await writeAuditLog({
          tx,
          actorId,
          action: 'attendance:checkin',
          entity: 'Event',
          entityId: eventId,
          meta: { source: 'QR_SELF' },
        });
      }
      return { result: created > 0 ? 'MARKED' : 'ALREADY_MARKED' };
    });
  }

  // Student shows this code to a volunteer.
  static async myQr(actorId: string, eventId: string) {
    const { ctx } = await context(prisma, actorId, eventId);
    requireOpen(ctx.event);
    const reg = await prisma.registration.findUnique({
      where: { eventId_userId: { eventId, userId: actorId } },
    });
    if (!reg || reg.status !== RegistrationStatus.REGISTERED) {
      throw new Forbidden('You are not registered for this event');
    }
    return { token: makeUserToken(eventId, actorId), expiresInSeconds: secondsLeftInWindow() };
  }

  // Volunteer scans a student's personal code.
  static async scan(actorId: string, eventId: string, token: string) {
    return prisma.$transaction(async (tx) => {
      const { actor, ctx } = await context(tx, actorId, eventId);
      if (!can(actor, Actions.ATTENDANCE_CHECKIN, ctx.resource)) {
        throw new Forbidden('You cannot scan for this event');
      }
      requireOpen(ctx.event);
      const userId = verifyUserToken(eventId, token);
      if (!userId) {
        throw new BadRequest('This code is invalid or has expired. Ask the student to refresh it.');
      }
      const reg = await tx.registration.findUnique({
        where: { eventId_userId: { eventId, userId } },
        include: { user: { select: { name: true } } },
      });
      if (!reg || reg.status !== RegistrationStatus.REGISTERED) {
        throw new Conflict('This student is not registered for this event');
      }
      const created = await markMany(tx, eventId, [userId], AttendanceSource.QR, actorId);
      if (created > 0) {
        await writeAuditLog({
          tx,
          actorId,
          action: 'attendance:checkin',
          entity: 'Event',
          entityId: eventId,
          meta: { source: 'QR_VOLUNTEER', userId },
        });
      }
      return { name: reg.user.name, result: created > 0 ? 'MARKED' : 'ALREADY_MARKED' };
    });
  }

  // Step 1 of CSV: check the file and return a report. Nothing is saved.
  static async importPreview(actorId: string, eventId: string, csv: string) {
    const { actor, ctx } = await context(prisma, actorId, eventId);
    if (!can(actor, Actions.ATTENDANCE_CSV, ctx.resource)) {
      throw new Forbidden('You cannot import attendance for this event');
    }
    requireMarkable(ctx.event);
    const r = await analyze(prisma, eventId, csv);
    return {
      totalRows: r.totalRows,
      validCount: r.valid.length,
      newCount: r.valid.filter((v) => !v.alreadyPresent).length,
      alreadyPresentCount: r.valid.filter((v) => v.alreadyPresent).length,
      errorCount: r.errors.length,
      valid: r.valid,
      errors: r.errors,
    };
  }

  // Step 2 of CSV: check the file again and save the valid rows.
  static async importConfirm(actorId: string, eventId: string, csv: string) {
    return prisma.$transaction(async (tx) => {
      const { actor, ctx } = await context(tx, actorId, eventId);
      if (!can(actor, Actions.ATTENDANCE_CSV, ctx.resource)) {
        throw new Forbidden('You cannot import attendance for this event');
      }
      requireMarkable(ctx.event);
      const r = await analyze(tx, eventId, csv);
      if (r.valid.length === 0) {
        throw new BadRequest('There are no valid rows to import');
      }
      const imported = await markMany(
        tx,
        eventId,
        r.valid.map((v) => v.userId),
        AttendanceSource.CSV,
        actorId,
      );
      await writeAuditLog({
        tx,
        actorId,
        action: 'attendance:csv-import',
        entity: 'Event',
        entityId: eventId,
        meta: { imported, rejected: r.errors.length },
      });
      return { imported, alreadyPresent: r.valid.length - imported, rejected: r.errors.length };
    });
  }

  // Owner or Coordinator marks one student present or absent.
  static async setManual(actorId: string, eventId: string, userId: string, present: boolean) {
    return prisma.$transaction(async (tx) => {
      const { actor, ctx } = await context(tx, actorId, eventId);
      if (!can(actor, Actions.ATTENDANCE_EDIT, ctx.resource)) {
        throw new Forbidden('You cannot edit attendance for this event');
      }
      requireMarkable(ctx.event);
      if (present) {
        const reg = await tx.registration.findUnique({
          where: { eventId_userId: { eventId, userId } },
        });
        if (!reg || reg.status !== RegistrationStatus.REGISTERED) {
          throw new Conflict('This student is not registered for this event');
        }
        await markMany(tx, eventId, [userId], AttendanceSource.MANUAL, actorId);
      } else {
        await tx.attendance.deleteMany({ where: { eventId, userId } });
      }
      await writeAuditLog({
        tx,
        actorId,
        action: 'attendance:manual',
        entity: 'Event',
        entityId: eventId,
        meta: { userId, present },
      });
      return { userId, present };
    });
  }

  static async list(actorId: string, eventId: string) {
    const { actor, ctx } = await context(prisma, actorId, eventId);
    if (!can(actor, Actions.ATTENDANCE_EDIT, ctx.resource)) {
      throw new Forbidden('You cannot see attendance for this event');
    }
    const rows = await prisma.attendance.findMany({
      where: { eventId },
      include: { user: { select: { id: true, name: true, email: true, rollNo: true } } },
      orderBy: { markedAt: 'asc' },
    });
    return {
      count: rows.length,
      items: rows.map((a) => ({
        userId: a.userId,
        name: a.user.name,
        email: a.user.email,
        rollNo: a.user.rollNo,
        source: a.source,
        markedAt: a.markedAt,
      })),
    };
  }
}