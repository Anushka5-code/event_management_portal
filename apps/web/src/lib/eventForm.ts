// Event times are typed in IST and sent to the API in UTC.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function isoToIstInput(iso: string): string {
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

export function istInputToIso(value: string): string {
  return new Date(`${value}:00+05:30`).toISOString();
}

export interface EventFormValues {
  title: string;
  description: string;
  rules: string;
  conditions: string;
  poster: string; // JPEG data URL, empty means no poster
  venue: string;
  startsAt: string; // IST, "YYYY-MM-DDTHH:mm"
  endsAt: string;
  registrationDeadline: string;
  capacity: string; // empty means no limit
  points: string;
  feedbackRequired: boolean;
  coordinatorsCanAddVolunteers: boolean;
  coordinatorsCanManageCertificates: boolean;
  teamEvent: boolean;
  minTeamSize: string;
  maxTeamSize: string;
}

export const emptyEventForm: EventFormValues = {
  title: '',
  description: '',
  rules: '',
  conditions: '',
  poster: '',
  venue: '',
  startsAt: '',
  endsAt: '',
  registrationDeadline: '',
  capacity: '',
  points: '0',
  feedbackRequired: false,
  coordinatorsCanAddVolunteers: false,
  coordinatorsCanManageCertificates: false,
  teamEvent: false,
  minTeamSize: '2',
  maxTeamSize: '4',
};

export interface EventForForm {
  title: string;
  description: string;
  rules?: string | null;
  conditions?: string | null;
  poster?: string | null;
  venue: string;
  startsAt: string;
  endsAt: string;
  registrationDeadline: string;
  capacity: number | null;
  points: number;
  feedbackRequired: boolean;
  coordinatorsCanAddVolunteers?: boolean;
  coordinatorsCanManageCertificates?: boolean;
  teamEvent?: boolean;
  minTeamSize?: number | null;
  maxTeamSize?: number | null;
}

export function fromEvent(ev: EventForForm): EventFormValues {
  return {
    title: ev.title,
    description: ev.description,
    rules: ev.rules ?? '',
    conditions: ev.conditions ?? '',
    poster: ev.poster ?? '',
    venue: ev.venue,
    startsAt: isoToIstInput(ev.startsAt),
    endsAt: isoToIstInput(ev.endsAt),
    registrationDeadline: isoToIstInput(ev.registrationDeadline),
    capacity: ev.capacity === null ? '' : String(ev.capacity),
    points: String(ev.points),
    feedbackRequired: ev.feedbackRequired,
    coordinatorsCanAddVolunteers: ev.coordinatorsCanAddVolunteers ?? false,
    coordinatorsCanManageCertificates: ev.coordinatorsCanManageCertificates ?? false,
    teamEvent: ev.teamEvent ?? false,
    minTeamSize: String(ev.minTeamSize ?? 2),
    maxTeamSize: String(ev.maxTeamSize ?? 4),
  };
}

// Only the Owner (or an Admin) may send the two coordinator flags.
export function toPayload(v: EventFormValues, includeFlags: boolean) {
  const base = {
    title: v.title.trim(),
    description: v.description.trim(),
    rules: v.rules.trim(),
    conditions: v.conditions.trim(),
    poster: v.poster || null,
    venue: v.venue.trim(),
    startsAt: istInputToIso(v.startsAt),
    endsAt: istInputToIso(v.endsAt),
    registrationDeadline: istInputToIso(v.registrationDeadline),
    capacity: v.capacity.trim() === '' ? null : Number(v.capacity),
    points: v.points.trim() === '' ? 0 : Number(v.points),
    feedbackRequired: v.feedbackRequired,
    teamEvent: v.teamEvent,
    minTeamSize: v.teamEvent ? Number(v.minTeamSize) : null,
    maxTeamSize: v.teamEvent ? Number(v.maxTeamSize) : null,
  };
  return includeFlags
    ? {
        ...base,
        coordinatorsCanAddVolunteers: v.coordinatorsCanAddVolunteers,
        coordinatorsCanManageCertificates: v.coordinatorsCanManageCertificates,
      }
    : base;
}