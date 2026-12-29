import axios from 'axios';

export type EventStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'REJECTED'
  | 'PUBLISHED'
  | 'REGISTRATION_CLOSED'
  | 'COMPLETED'
  | 'CERTIFICATES_ISSUED'
  | 'CANCELLED';

export interface EventItem {
  id: string;
  title: string;
  description: string;
  venue: string;
  startsAt: string;
  endsAt: string;
  registrationDeadline: string;
  capacity: number | null;
  points: number;
  feedbackRequired: boolean;
  status: EventStatus;
  rules?: string | null;
  conditions?: string | null;
  poster?: string | null;
}

export interface EventDetailData extends EventItem {
  myRole: 'OWNER' | 'COORDINATOR' | 'VOLUNTEER' | null;
  isApprover: boolean;
  teamEvent: boolean;
  minTeamSize: number | null;
  maxTeamSize: number | null;
}

export interface EventList {
  items: EventItem[];
  total: number;
  page: number;
  limit: number;
}

export interface MyRegistration {
  id: string;
  status: 'REGISTERED' | 'WAITLISTED';
  registeredAt: string;
  waitlistPosition: number | null;
  event: {
    id: string;
    title: string;
    venue: string;
    startsAt: string;
    endsAt: string;
    status: EventStatus;
  };
}

// Dates are stored in UTC. The screen always shows IST.
const istFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatIst(iso: string): string {
  return `${istFormat.format(new Date(iso))} IST`;
}

export function errorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string } | undefined;
    if (data?.error) return data.error;
    if (err.response?.status === 429) {
      return 'Too many attempts. Please wait a minute and try again.';
    }
  }
  return fallback;
}