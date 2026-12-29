import { useState, type FormEvent } from 'react';
import { emptyEventForm, istInputToIso, type EventFormValues } from '../lib/eventForm';
import DateTimeField from './DateTimeField';
import PosterInput from './PosterInput';

interface Props {
  initial?: EventFormValues;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (values: EventFormValues, forApproval: boolean) => void;
  showApproval?: boolean;
  onCancel?: () => void;
}

const field = 'w-full border rounded px-3 py-2 text-sm';

export default function EventForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  showApproval,
  onCancel,
}: Props) {
  const [v, setV] = useState<EventFormValues>(initial ?? emptyEventForm);
  const [localError, setLocalError] = useState<string | null>(null);

  function set<K extends keyof EventFormValues>(key: K, value: EventFormValues[K]) {
    setV((prev) => ({ ...prev, [key]: value }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);

    if (!v.startsAt || !v.endsAt || !v.registrationDeadline) {
      setLocalError('Please choose the date, hour, minutes and AM or PM for all three times.');
      return;
    }

    const start = new Date(istInputToIso(v.startsAt)).getTime();
    const end = new Date(istInputToIso(v.endsAt)).getTime();
    const deadline = new Date(istInputToIso(v.registrationDeadline)).getTime();

    if (v.title.trim().length < 3) {
      setLocalError('The title needs at least 3 characters.');
      return;
    }
    if (end <= start) {
      setLocalError('The end time must be after the start time.');
      return;
    }
    if (deadline > start) {
      setLocalError('The registration deadline must be on or before the start time.');
      return;
    }
    if (v.capacity.trim() !== '' && (!Number.isInteger(Number(v.capacity)) || Number(v.capacity) < 1)) {
      setLocalError('Seats must be a whole number of 1 or more, or empty for no limit.');
      return;
    }
    const pts = Number(v.points.trim() === '' ? '0' : v.points);
    if (!Number.isInteger(pts) || pts < 0 || pts > 100) {
      setLocalError('Activity points must be a whole number from 0 to 100.');
      return;
    }
        const min = Number(v.minTeamSize);
    const max = Number(v.maxTeamSize);
    if (v.teamEvent && !(Number.isInteger(min) && Number.isInteger(max) && min >= 2 && max >= min && max <= 20)) {
      setLocalError('Team size must be from 2 to 20, and the maximum cannot be below the minimum.');
      return;
    }
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    onSubmit(v, submitter?.getAttribute('data-approval') === 'yes');
  }

  const shown = localError ?? error;

  return (
    <form onSubmit={submit} className="space-y-4">
      {shown && <p className="text-sm text-red-600">{shown}</p>}

      <div>
        <label className="block text-sm mb-1" htmlFor="title">Title</label>
        <input id="title" required className={field} value={v.title} onChange={(e) => set('title', e.target.value)} />
      </div>

      <div>
        <label className="block text-sm mb-1" htmlFor="description">Description</label>
        <textarea
          id="description"
          required
          rows={4}
          className={field}
          value={v.description}
          onChange={(e) => set('description', e.target.value)}
        />
      </div>

      <label className="block text-sm">
        Rules and details
        <textarea rows={4} className={field} value={v.rules} onChange={(e) => set('rules', e.target.value)} />
      </label>

      <label className="block text-sm">
        Conditions
        <textarea rows={3} className={field} value={v.conditions} onChange={(e) => set('conditions', e.target.value)} />
      </label>

      <PosterInput value={v.poster} onChange={(x) => set('poster', x)} />

      <div>
        <label className="block text-sm mb-1" htmlFor="venue">Venue</label>
        <input id="venue" required className={field} value={v.venue} onChange={(e) => set('venue', e.target.value)} />
      </div>

      <p className="text-xs text-gray-500">All times are in Indian Standard Time (IST).</p>
      <div className="space-y-4">
        <DateTimeField id="startsAt" label="Starts" value={v.startsAt} onChange={(x) => set('startsAt', x)} />
        <DateTimeField id="endsAt" label="Ends" value={v.endsAt} onChange={(x) => set('endsAt', x)} />
        <DateTimeField
          id="deadline"
          label="Register before"
          value={v.registrationDeadline}
          onChange={(x) => set('registrationDeadline', x)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm mb-1" htmlFor="capacity">Seats (empty = no limit)</label>
          <input id="capacity" type="number" min={1} className={field} value={v.capacity} onChange={(e) => set('capacity', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="points">Activity points</label>
          <input id="points" type="number" min={0} max={100} className={field} value={v.points} onChange={(e) => set('points', e.target.value)} />
        </div>
      </div>
           <div className="space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.teamEvent} onChange={(e) => set('teamEvent', e.target.checked)} />
          This is a team event
        </label>
        {v.teamEvent && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              Minimum team size
              <input type="number" min={2} max={20} className={field} value={v.minTeamSize} onChange={(e) => set('minTeamSize', e.target.value)} />
            </label>
            <label className="block">
              Maximum team size
              <input type="number" min={2} max={20} className={field} value={v.maxTeamSize} onChange={(e) => set('maxTeamSize', e.target.value)} />
            </label>
          </div>
        )}
      </div>
      <div className="space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.feedbackRequired} onChange={(e) => set('feedbackRequired', e.target.checked)} />
          Students must give feedback before downloading their certificate
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.coordinatorsCanAddVolunteers} onChange={(e) => set('coordinatorsCanAddVolunteers', e.target.checked)} />
          Coordinators can add volunteers
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.coordinatorsCanManageCertificates} onChange={(e) => set('coordinatorsCanManageCertificates', e.target.checked)} />
          Coordinators can manage certificates
        </label>
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50">
          {busy ? 'Saving…' : submitLabel}
        </button>
        {showApproval && (
          <button type="submit" data-approval="yes" disabled={busy} className="bg-green-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50">
            Submit for approval
          </button>
        )}
        {onCancel && (
          <button type="button" onClick={onCancel} className="border rounded px-4 py-2 text-sm">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}