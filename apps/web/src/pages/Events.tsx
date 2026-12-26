import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage, formatIst, type EventList, type EventStatus } from '../lib/utils';
import StatusBadge from '../components/StatusBadge';

const FILTERS: { value: '' | EventStatus; label: string }[] = [
  { value: '', label: 'All events' },
  { value: 'PUBLISHED', label: 'Open for registration' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CERTIFICATES_ISSUED', label: 'Certificates issued' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export default function Events() {
  const [status, setStatus] = useState<'' | EventStatus>('');

  const q = useQuery({
    queryKey: ['events', status],
    queryFn: async () =>
      (
        await api.get<EventList>('/events', {
          params: { status: status || undefined, limit: 50 },
        })
      ).data,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Events</h1>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as '' | EventStatus)}
          className="border rounded px-3 py-2 text-sm bg-white"
          aria-label="Filter events"
        >
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      {q.isLoading && <p className="text-gray-600">Loading events…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}

      {q.data && q.data.items.length === 0 && (
        <div className="bg-white rounded-lg shadow p-6 text-gray-600">
          <p className="font-medium text-gray-800">No events found</p>
          <p className="text-sm mt-1">Try another filter.</p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {q.data?.items.map((ev) => (
          <Link
            key={ev.id}
            to={`/events/${ev.id}`}
            className="block bg-white rounded-lg shadow p-4 hover:shadow-md transition"
          >
                        {ev.poster && (
              <img src={ev.poster} alt="" className="w-full h-40 object-cover rounded mb-3" />
            )}
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-semibold">{ev.title}</h2>
              <StatusBadge status={ev.status} />
            </div>
            <p className="text-sm text-gray-600 mt-2">{formatIst(ev.startsAt)}</p>
            <p className="text-sm text-gray-600">{ev.venue}</p>
            <p className="text-xs text-gray-500 mt-2">
              {ev.capacity === null ? 'No seat limit' : `${ev.capacity} seats`}
              {ev.points > 0 ? ` · ${ev.points} activity points` : ''}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}