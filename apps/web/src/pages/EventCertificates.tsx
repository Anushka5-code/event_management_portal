import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage, formatIst, type EventDetailData } from '../lib/utils';
import StatusBadge from '../components/StatusBadge';
import CertificateBackground from '../components/CertificateBackground';

interface CertRow {
  id: string;
  code: string;
  type: 'PARTICIPANT' | 'WINNER' | 'VOLUNTEER' | 'ORGANIZER';
  status: 'ISSUED' | 'REVOKED';
  name: string;
  email: string;
  issuedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
  pdfReady: boolean;
}

interface FeedbackData {
  count: number;
  average: number | null;
  items: { rating: number; comment: string | null; createdAt: string }[];
}

type Msg = { kind: 'ok' | 'error'; text: string };

function Row({ cert, onMessage }: { cert: CertRow; onMessage: (m: Msg) => void }) {
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');

  const refresh = () => qc.invalidateQueries({ queryKey: ['event-certificates', cert.id] });

  const revoke = useMutation({
    mutationFn: async () =>
      (await api.post(`/certificates/${cert.id}/revoke`, { reason: reason.trim() })).data,
    onSuccess: () => {
      onMessage({ kind: 'ok', text: 'Certificate revoked.' });
      setAsking(false);
      setReason('');
      qc.invalidateQueries({ queryKey: ['event-certificates'] });
      refresh();
    },
    onError: (err) => onMessage({ kind: 'error', text: errorMessage(err) }),
  });

  const reissue = useMutation({
    mutationFn: async () => (await api.post(`/certificates/${cert.id}/reissue`)).data,
    onSuccess: () => {
      onMessage({ kind: 'ok', text: 'Certificate reissued with a new code. The old code no longer works.' });
      qc.invalidateQueries({ queryKey: ['event-certificates'] });
    },
    onError: (err) => onMessage({ kind: 'error', text: errorMessage(err) }),
  });

  const revoked = cert.status === 'REVOKED';

  return (
    <li className="py-3 space-y-2 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-medium">
            {cert.name} <span className="text-gray-500 font-normal">· {cert.type.toLowerCase()}</span>
          </div>
          <div className="text-gray-500">{cert.email}</div>
          <div className="text-gray-500">
            Code: <span className="font-mono">{cert.code}</span> ·{' '}
            {revoked ? (
              <span className="text-red-700">
                revoked {cert.revokedAt ? formatIst(cert.revokedAt) : ''}
                {cert.revokeReason ? ` (${cert.revokeReason})` : ''}
              </span>
            ) : cert.pdfReady ? (
              'PDF ready'
            ) : (
              'PDF is being prepared'
            )}
          </div>
        </div>

        <div className="flex gap-2 shrink-0">
          <Link to={`/verify/${cert.code}`} className="border rounded px-3 py-1 text-xs">
            Check page
          </Link>
          {revoked ? (
            <button
              disabled={reissue.isPending}
              onClick={() => reissue.mutate()}
              className="border border-blue-600 text-blue-600 rounded px-3 py-1 text-xs disabled:opacity-50"
            >
              Reissue
            </button>
          ) : (
            <button
              onClick={() => setAsking((v) => !v)}
              className="border border-red-600 text-red-600 rounded px-3 py-1 text-xs"
            >
              Revoke
            </button>
          )}
        </div>
      </div>

      {asking && !revoked && (
        <div className="flex gap-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for revoking (at least 3 characters)"
            className="flex-1 border rounded px-3 py-2 text-sm"
          />
          <button
            disabled={revoke.isPending || reason.trim().length < 3}
            onClick={() => revoke.mutate()}
            className="bg-red-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
          >
            Confirm revoke
          </button>
        </div>
      )}
    </li>
  );
}

export default function EventCertificates() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const [winners, setWinners] = useState('');
  const [message, setMessage] = useState<Msg | null>(null);

  const eventQ = useQuery({
    queryKey: ['event', id],
    enabled: id !== '',
    queryFn: async () => (await api.get<EventDetailData>(`/events/${id}`)).data,
  });

  const certsQ = useQuery({
    queryKey: ['event-certificates', id],
    enabled: id !== '',
    retry: false,
    queryFn: async () => (await api.get<CertRow[]>(`/events/${id}/certificates`)).data,
    refetchInterval: (query) =>
      query.state.data?.some((c) => c.status === 'ISSUED' && !c.pdfReady) ? 3000 : false,
  });

  const feedbackQ = useQuery({
    queryKey: ['event-feedback', id],
    enabled: id !== '',
    retry: false,
    queryFn: async () => (await api.get<FeedbackData>(`/events/${id}/feedback`)).data,
  });

  const generate = useMutation({
    mutationFn: async () => {
      const winnerEmails = winners
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e !== '');
      return (
        await api.post<{ created: number; total: number; skipped: number }>(
          `/events/${id}/certificates/generate`,
          winnerEmails.length > 0 ? { winnerEmails } : {},
        )
      ).data;
    },
    onSuccess: (d) => {
      setMessage({
        kind: 'ok',
        text: `${d.created} certificates created, ${d.skipped} already existed.`,
      });
      qc.invalidateQueries({ queryKey: ['event-certificates', id] });
      qc.invalidateQueries({ queryKey: ['event', id] });
    },
    onError: (err) => setMessage({ kind: 'error', text: errorMessage(err) }),
  });

  const ev = eventQ.data;
  if (eventQ.isLoading) return <p className="text-gray-600">Loading…</p>;
  if (eventQ.isError || !ev) {
    return <p className="text-sm text-red-600">{errorMessage(eventQ.error, 'Event not found.')}</p>;
  }

  const completed = ev.status === 'COMPLETED' || ev.status === 'CERTIFICATES_ISSUED';

  return (
    <div className="space-y-6 max-w-3xl">
      <Link to={`/events/${id}/manage`} className="text-blue-600 text-sm">
        ← Manage event
      </Link>

      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold">Certificates: {ev.title}</h1>
        <StatusBadge status={ev.status} />
      </div>

      {message && (
        <p className={`text-sm ${message.kind === 'ok' ? 'text-green-700' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
      <CertificateBackground eventId={id} />
      <div className="bg-white rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold">Generate certificates</h2>
        {completed ? (
          <>
            <p className="text-sm text-gray-600">
              Students who attended get a participation certificate. Volunteers and the organizing
              team get their own certificates. You can safely run this again. Existing certificates
              are skipped.
            </p>
            <div>
              <label className="block text-sm mb-1" htmlFor="winners">
                Winner emails (optional, separated by commas or new lines)
              </label>
              <textarea
                id="winners"
                rows={2}
                value={winners}
                onChange={(e) => setWinners(e.target.value)}
                className="w-full border rounded px-3 py-2 text-sm"
                placeholder="student@college.edu"
              />
            </div>
            <button
              disabled={generate.isPending}
              onClick={() => {
                setMessage(null);
                generate.mutate();
              }}
              className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
            >
              {generate.isPending ? 'Generating…' : 'Generate certificates'}
            </button>
          </>
        ) : (
          <p className="text-sm text-gray-600">
            Complete the event first (on the Manage event page). Then you can generate certificates.
          </p>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 space-y-3">
        <h2 className="font-semibold">Issued certificates</h2>
        {certsQ.isLoading && <p className="text-sm text-gray-600">Loading…</p>}
        {certsQ.isError && <p className="text-sm text-red-600">{errorMessage(certsQ.error)}</p>}
        {certsQ.data && certsQ.data.length === 0 && (
          <p className="text-sm text-gray-600">No certificates have been generated yet.</p>
        )}
        <ul className="divide-y">
          {certsQ.data?.map((c) => (
            <Row key={c.id} cert={c} onMessage={setMessage} />
          ))}
        </ul>
      </div>

      {feedbackQ.data && (
        <div className="bg-white rounded-lg shadow p-6 space-y-3">
          <h2 className="font-semibold">Feedback</h2>
          <p className="text-sm text-gray-700">
            {feedbackQ.data.count === 0
              ? 'No feedback yet.'
              : `${feedbackQ.data.count} responses · average rating ${feedbackQ.data.average?.toFixed(1)} out of 5`}
          </p>
          <ul className="divide-y text-sm">
            {feedbackQ.data.items.map((f, i) => (
              <li key={i} className="py-2">
                <span className="font-medium">{f.rating}/5</span>
                {f.comment ? ` · ${f.comment}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}