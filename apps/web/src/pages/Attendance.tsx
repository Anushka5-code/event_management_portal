import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage, type EventDetailData } from '../lib/utils';
import StatusBadge from '../components/StatusBadge';
import RotatingCode from '../components/RotatingCode';
import CsvImport from '../components/CsvImport';

interface RegItem {
  userId: string;
  name: string;
  email: string;
  rollNo: string | null;
  status: 'REGISTERED' | 'WAITLISTED';
}

interface RegList {
  capacity: number | null;
  registeredCount: number;
  waitlistedCount: number;
  items: RegItem[];
}

interface AttItem {
  userId: string;
  source: 'QR' | 'CSV' | 'MANUAL';
}

interface AttList {
  count: number;
  items: AttItem[];
}
async function downloadCsv(eventId: string) {
  try {
    const res = await api.get(`/events/${eventId}/registrations/export`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'registrations.csv';
    link.click();
    URL.revokeObjectURL(url);
  } catch {
    window.alert('Could not download the file.');
  }
}
export default function Attendance() {
  const { id = '' } = useParams();
  const qc = useQueryClient();

  const eventQ = useQuery({
    queryKey: ['event', id],
    enabled: id !== '',
    queryFn: async () => (await api.get<EventDetailData>(`/events/${id}`)).data,
  });

  const regsQ = useQuery({
    queryKey: ['registrations', id],
    enabled: id !== '',
    queryFn: async () => (await api.get<RegList>(`/events/${id}/registrations`)).data,
    refetchInterval: 10000,
  });

  const attQ = useQuery({
    queryKey: ['attendance', id],
    enabled: id !== '',
    queryFn: async () => (await api.get<AttList>(`/events/${id}/attendance`)).data,
    refetchInterval: 5000,
  });

  const mark = useMutation({
    mutationFn: async (v: { userId: string; present: boolean }) =>
      (await api.put(`/events/${id}/attendance/${v.userId}`, { present: v.present })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance', id] }),
  });

  const ev = eventQ.data;
  const present = new Map((attQ.data?.items ?? []).map((a) => [a.userId, a]));
  const registered = (regsQ.data?.items ?? []).filter((r) => r.status === 'REGISTERED');
  const open = ev?.status === 'PUBLISHED' || ev?.status === 'REGISTRATION_CLOSED';

  if (eventQ.isLoading) return <p className="text-gray-600">Loading…</p>;
  if (eventQ.isError || !ev) {
    return <p className="text-sm text-red-600">{errorMessage(eventQ.error, 'Event not found.')}</p>;
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <Link to={`/events/${id}/manage`} className="text-blue-600 text-sm">
        ← Manage event
      </Link>

      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold">Attendance: {ev.title}</h1>
        <StatusBadge status={ev.status} />
      </div>
      <button onClick={() => downloadCsv(id)} className="text-sm text-blue-600 font-medium">
        Download CSV
      </button>
      <div className="bg-white rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold">Check-in code</h2>
        {open ? (
          <>
            <p className="text-sm text-gray-600">
              Show this on a screen. Students scan it with their phone. It changes every 20 seconds.
              Check-in works from 30 minutes before the start to 30 minutes after the end.
            </p>
            <RotatingCode
              endpoint={`/events/${id}/checkin-token`}
              method="post"
              linkPath={(t) => `/checkin/${id}?t=${encodeURIComponent(t)}`}
              help="Students scan this code to mark themselves present."
            />
          </>
        ) : (
          <p className="text-sm text-gray-600">
            The check-in code is only available while the event is open. You can still mark
            attendance by hand or with a CSV file.
          </p>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Registered students</h2>
          <p className="text-sm text-gray-600">
            {attQ.data?.count ?? 0} present · {regsQ.data?.registeredCount ?? 0} registered ·{' '}
            {regsQ.data?.waitlistedCount ?? 0} on the waitlist
          </p>
        </div>

        {(regsQ.isError || attQ.isError) && (
          <p className="text-sm text-red-600">{errorMessage(regsQ.error ?? attQ.error)}</p>
        )}
        {mark.isError && <p className="text-sm text-red-600">{errorMessage(mark.error)}</p>}

        {registered.length === 0 && !regsQ.isLoading && (
          <p className="text-sm text-gray-600">No registered students yet.</p>
        )}

        <ul className="divide-y text-sm">
          {registered.map((r) => {
            const a = present.get(r.userId);
            return (
              <li key={r.userId} className="py-2 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-gray-500">
                    {r.email}
                    {r.rollNo ? ` · ${r.rollNo}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={a ? 'text-green-700' : 'text-gray-500'}>
                    {a ? `Present (${a.source.toLowerCase()})` : 'Absent'}
                  </span>
                  <button
                    disabled={mark.isPending}
                    onClick={() => mark.mutate({ userId: r.userId, present: !a })}
                    className="border rounded px-3 py-1 text-xs disabled:opacity-50"
                  >
                    {a ? 'Mark absent' : 'Mark present'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="bg-white rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold">Import attendance from CSV</h2>
        <CsvImport eventId={id} />
      </div>
    </div>
  );
}