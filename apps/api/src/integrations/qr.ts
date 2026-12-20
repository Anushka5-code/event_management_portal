import { createHmac, timingSafeEqual } from 'crypto';
import { env } from '../config/env';

const WINDOW_SECONDS = 30;

function currentWindow(now: number): number {
  return Math.floor(now / 1000 / WINDOW_SECONDS);
}

function sign(data: string): string {
  return createHmac('sha256', `${env.JWT_ACCESS_SECRET}:checkin`)
    .update(data)
    .digest('hex')
    .slice(0, 32);
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// A token is accepted in its own 30 s window and the next one, so it lives 30 to 60 s.
function windowOk(w: number, now: number): boolean {
  const cur = currentWindow(now);
  return Number.isInteger(w) && (w === cur || w === cur - 1);
}

export function secondsLeftInWindow(now: number = Date.now()): number {
  const w = currentWindow(now);
  return (w + 1) * WINDOW_SECONDS - Math.floor(now / 1000);
}

// Shown on the organizer screen. Bound to one event.
export function makeEventToken(eventId: string, now: number = Date.now()): string {
  const w = currentWindow(now);
  return `E.${w}.${sign(`E:${eventId}:${w}`)}`;
}

export function verifyEventToken(eventId: string, token: string, now: number = Date.now()): boolean {
  const p = token.split('.');
  if (p.length !== 3 || p[0] !== 'E') return false;
  const w = Number(p[1]);
  if (!windowOk(w, now)) return false;
  return safeEqual(p[2], sign(`E:${eventId}:${w}`));
}

// Shown on the student's phone. Bound to one event and one student.
export function makeUserToken(eventId: string, userId: string, now: number = Date.now()): string {
  const w = currentWindow(now);
  return `U.${userId}.${w}.${sign(`U:${eventId}:${userId}:${w}`)}`;
}

// Returns the student's id when the token is valid, otherwise null.
export function verifyUserToken(eventId: string, token: string, now: number = Date.now()): string | null {
  const p = token.split('.');
  if (p.length !== 4 || p[0] !== 'U') return null;
  const userId = p[1];
  const w = Number(p[2]);
  if (!windowOk(w, now)) return null;
  return safeEqual(p[3], sign(`U:${eventId}:${userId}:${w}`)) ? userId : null;
}