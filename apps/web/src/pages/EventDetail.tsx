import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { api } from '../lib/api';
import {
  errorMessage,
  formatIst,
  type EventDetailData,
  type MyRegistration,
} from '../lib/utils';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../hooks/useAuth';
import TeamForm from '../components/TeamForm';


type Msg = { kind: 'ok' | 'error'; text: string };

export default function EventDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
    const { user } = useAuth();
  const [message, setMessage] = useState<Msg | null>(null);

  const eventQ = useQuery({
    queryKey: ['event', id],
    enabled: id !== '',
    queryFn: async () => (await api.get<EventDetailData>(`/events/${id}`)).data,
  });

  const regsQ = useQuery({
    queryKey: ['my-registrations'],
    queryFn: async () => (await api.get<MyRegistration[]>('/me/registrations')).data,
  });

  const register = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ status: 'REGISTERED' | 'WAITLISTED'; waitlistPosition: number | null }>(
          `/events/${id}/register`,
        )
      ).data,
    onSuccess: (data) => {
      setMessage({
        kind: 'ok',
        text:
          data.status === 'REGISTERED'
            ? 'You are registered.'
            : `The event is full. You are on the waitlist at position ${data.waitlistPosition}.`,
      });
      qc.invalidateQueries({ queryKey: ['my-registrations'] });
    },
    onError: (err) => setMessage({ kind: 'error', text: errorMessage(err) }),
  });

  const cancel = useMutation({
    mutationFn: async () => (await api.delete(`/events/${id}/register`)).data,
    onSuccess: () => {
      setMessage({ kind: 'ok', text: 'Your registration was cancelled.' });
      qc.invalidateQueries({ queryKey: ['my-registrations'] });
    },
    onError: (err) => setMessage({ kind: 'error', text: errorMessage(err) }),
  });

  if (eventQ.isLoading) return <p className="text-gray-600">Loading event…</p>;

  if (eventQ.isError) {
    const notFound = axios.isAxiosError(eventQ.error) && eventQ.error.response?.status === 404;
    return (
      <div className="space-y-4">
        <p className="text-sm text-red-600">
          {notFound ? 'This event was not found.' : errorMessage(eventQ.error)}
        </p>
        <Link to="/events" className="text-blue-600 text-sm">
          Back to events
        </Link>
      </div>
    );
  }

  const ev = eventQ.data;
  if (!ev) return null;

  const myReg = regsQ.data?.find((r) => r.event.id === ev.id) ?? null;
  const now = new Date();
  const deadlinePassed = now > new Date(ev.registrationDeadline);
  const started = now >= new Date(ev.startsAt);
  const registrationOpen = ev.status === 'PUBLISHED' && !deadlinePassed;
  const canCancel =
    myReg !== null &&
        !ev.teamEvent &&
    (ev.status === 'PUBLISHED' || ev.status === 'REGISTRATION_CLOSED') &&
    !started;

  return (
    <div className="space-y-6 max-w-3xl">
            <div className="flex items-center justify-between">
        <Link to="/events" className="text-blue-600 text-sm">
          ← Back to events
        </Link>
        {(ev.myRole || ev.isApprover || user?.roles.includes('ADMIN')) && (
          <Link to={`/events/${ev.id}/manage`} className="text-blue-600 text-sm font-medium">
            Manage event
          </Link>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold">{ev.title}</h1>
          <StatusBadge status={ev.status} />
        </div>
        {ev.poster && (
          <img src={ev.poster} alt="Event poster" className="w-full max-h-96 object-contain rounded" />
        )}
        <p className="text-gray-700 whitespace-pre-line">{ev.description}</p>
        {ev.rules && (
          <div>
            <h2 className="font-semibold">Rules and details</h2>
            <p className="text-sm text-gray-700 whitespace-pre-line">{ev.rules}</p>
          </div>
        )}
        {ev.conditions && (
          <div>
            <h2 className="font-semibold">Conditions</h2>
            <p className="text-sm text-gray-700 whitespace-pre-line">{ev.conditions}</p>
          </div>
        )}
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-gray-500">Starts</dt>
            <dd>{formatIst(ev.startsAt)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Ends</dt>
            <dd>{formatIst(ev.endsAt)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Venue</dt>
            <dd>{ev.venue}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Register before</dt>
            <dd>{formatIst(ev.registrationDeadline)}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Seats</dt>
            <dd>{ev.capacity === null ? 'No limit' : ev.capacity}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Activity points</dt>
            <dd>{ev.points}</dd>
          </div>
        </dl>

        {ev.feedbackRequired && (
          <p className="text-sm text-gray-600">
            Feedback is required before you can download your participation certificate.
          </p>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 space-y-4">
        <h2 className="font-semibold">Registration</h2>

        {message && (
          <p className={`text-sm ${message.kind === 'ok' ? 'text-green-700' : 'text-red-600'}`}>
            {message.text}
          </p>
        )}

        {ev.myRole ? (
          <p className="text-sm text-gray-700">
            You are on the team of this event as <strong>{ev.myRole.toLowerCase()}</strong>. Team
            members cannot register as students.
          </p>
        ) : ev.isApprover ? (
          <p className="text-sm text-gray-700">You are the faculty approver of this event.</p>
        ) : myReg ? (
          <div className="space-y-3">
            <p className="text-sm">
              {myReg.status === 'REGISTERED'
                ? 'You are registered for this event.'
                : `You are on the waitlist at position ${myReg.waitlistPosition}. You will be moved up if a seat opens.`}
            </p>
                       {myReg.status === 'REGISTERED' &&
              (ev.status === 'PUBLISHED' || ev.status === 'REGISTRATION_CLOSED') && (
                <div className="flex flex-wrap gap-3">
                  <Link
                    to={`/events/${ev.id}/qr`}
                    className="bg-blue-600 text-white rounded px-4 py-2 text-sm"
                  >
                    Show my check-in code
                  </Link>
                  <Link
                    to={`/checkin/${ev.id}`}
                    className="border border-blue-600 text-blue-600 rounded px-4 py-2 text-sm"
                  >
                    Enter the event code
                  </Link>
                </div>
              )}
                       {myReg.status === 'REGISTERED' &&
              (ev.status === 'COMPLETED' || ev.status === 'CERTIFICATES_ISSUED') && (
                <div className="flex flex-wrap gap-3">
                  <Link
                    to={`/events/${ev.id}/feedback`}
                    className="bg-blue-600 text-white rounded px-4 py-2 text-sm"
                  >
                    Give feedback
                  </Link>
                  <Link
                    to="/certificates"
                    className="border border-blue-600 text-blue-600 rounded px-4 py-2 text-sm"
                  >
                    My certificates
                  </Link>
                </div>
              )}
            {canCancel && (
              <button
                onClick={() => {
                  setMessage(null);
                  cancel.mutate();
                }}
                disabled={cancel.isPending}
                className="border border-red-600 text-red-600 rounded px-4 py-2 text-sm disabled:opacity-50"
              >
                {cancel.isPending ? 'Cancelling…' : 'Cancel registration'}
              </button>
            )}
          </div>
                  ) : registrationOpen && ev.teamEvent ? (
          <TeamForm eventId={ev.id} min={ev.minTeamSize ?? 2} max={ev.maxTeamSize ?? 4} />
        ) : registrationOpen ? (
          <button
            onClick={() => {
              setMessage(null);
              register.mutate();
            }}
            disabled={register.isPending}
            className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
          >
            {register.isPending ? 'Registering…' : 'Register'}
          </button>
        ) : (
          <p className="text-sm text-gray-600">
            {ev.status === 'PUBLISHED'
              ? 'The registration deadline has passed.'
              : 'Registration is not open for this event.'}
          </p>
        )}
      </div>
    </div>
  );
}