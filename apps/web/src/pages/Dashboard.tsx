import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { api } from '../lib/api';
import { errorMessage, formatIst, type EventItem, type MyRegistration } from '../lib/utils';
import StatusBadge from '../components/StatusBadge';
import ActivityPoints from '../components/ActivityPoints';

type Tab = 'participating' | 'organizing';
type Organizing = EventItem & { myRole: 'OWNER' | 'COORDINATOR' | 'VOLUNTEER' };

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="bg-white rounded-lg shadow p-6 text-gray-600">
      <p className="font-medium text-gray-800">{title}</p>
      <p className="text-sm mt-1">{text}</p>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('participating');

  const regsQ = useQuery({
    queryKey: ['my-registrations'],
    queryFn: async () => (await api.get<MyRegistration[]>('/me/registrations')).data,
  });

  const orgQ = useQuery({
    queryKey: ['organizing'],
    queryFn: async () => (await api.get<Organizing[]>('/events/organizing')).data,
  });

  const tabClass = (t: Tab) =>
    `px-4 py-2 text-sm font-medium border-b-2 ${
      tab === t
        ? 'border-blue-600 text-blue-600'
        : 'border-transparent text-gray-600 hover:text-gray-900'
    }`;

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">Welcome, {user?.name}</h1>

      <div className="border-b flex gap-2" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'participating'}
          className={tabClass('participating')}
          onClick={() => setTab('participating')}
        >
          Participating
        </button>
        <button
          role="tab"
          aria-selected={tab === 'organizing'}
          className={tabClass('organizing')}
          onClick={() => setTab('organizing')}
        >
          Organizing
        </button>
      </div>

      {tab === 'participating' && (
        <div role="tabpanel" className="space-y-3">
          {regsQ.isLoading && <p className="text-gray-600">Loading…</p>}
          {regsQ.isError && <p className="text-sm text-red-600">{errorMessage(regsQ.error)}</p>}
          {regsQ.data && regsQ.data.length === 0 && (
            <Empty
              title="No registrations yet"
              text="Open the Events page and register for an event."
            />
          )}
          {regsQ.data?.map((r) => (
            <div key={r.id} className="bg-white rounded-lg shadow p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/events/${r.event.id}`} className="font-semibold text-blue-700">
                  {r.event.title}
                </Link>
                <StatusBadge status={r.event.status} />
              </div>
              <p className="text-sm text-gray-600">
                {formatIst(r.event.startsAt)} · {r.event.venue}
              </p>
              <p className="text-sm">
                {r.status === 'REGISTERED'
                  ? 'You are registered.'
                  : `On the waitlist at position ${r.waitlistPosition}.`}
              </p>
              {r.status === 'REGISTERED' &&
                (r.event.status === 'PUBLISHED' || r.event.status === 'REGISTRATION_CLOSED') && (
                  <Link
                    to={`/events/${r.event.id}/qr`}
                    className="inline-block text-sm text-blue-600 font-medium"
                  >
                    Show my check-in code
                  </Link>
                )}
            </div>
          ))}
        </div>
      )}

      {tab === 'organizing' && (
        <div role="tabpanel" className="space-y-3">
          {orgQ.isLoading && <p className="text-gray-600">Loading…</p>}
          {orgQ.isError && <p className="text-sm text-red-600">{errorMessage(orgQ.error)}</p>}
          {orgQ.data && orgQ.data.length === 0 && (
            <Empty
              title="No events yet"
              text="Events you create or help organize will show here."
            />
          )}
          {orgQ.data?.map((ev) => (
            <div key={ev.id} className="bg-white rounded-lg shadow p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <Link to={`/events/${ev.id}`} className="font-semibold text-blue-700">
                  {ev.title}
                </Link>
                <StatusBadge status={ev.status} />
              </div>
              <p className="text-sm text-gray-600">
                {formatIst(ev.startsAt)} · {ev.venue} · you are {ev.myRole.toLowerCase()}
              </p>
              <Link
                to={`/events/${ev.id}/manage`}
                className="inline-block text-sm text-blue-600 font-medium"
              >
                Manage event
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}