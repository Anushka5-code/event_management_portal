import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage, formatIst, type EventItem } from '../lib/utils';

interface Pending {
  approvalId: string;
  approverId: string;
  event: EventItem;
}

function ApprovalCard({ item }: { item: Pending }) {
  const qc = useQueryClient();
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);

  const decide = useMutation({
    mutationFn: async (kind: 'approve' | 'reject') =>
      (
        await api.post(`/events/${item.event.id}/${kind}`, {
          remarks: remarks.trim() || undefined,
        })
      ).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pending-approvals'] });
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['event', item.event.id] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  function reject() {
    setError(null);
    if (remarks.trim() === '') {
      setError('Please write the reason for rejecting.');
      return;
    }
    decide.mutate('reject');
  }

  const ev = item.event;
  return (
    <div className="bg-white rounded-lg shadow p-4 space-y-3">
      <div>
        <h2 className="font-semibold">{ev.title}</h2>
        <p className="text-sm text-gray-600">
          {formatIst(ev.startsAt)} · {ev.venue}
        </p>
        <p className="text-sm text-gray-700 mt-2 whitespace-pre-line">{ev.description}</p>
        <Link to={`/events/${ev.id}`} className="text-blue-600 text-sm">
          Open event page
        </Link>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <textarea
        rows={2}
        placeholder="Remarks (required when rejecting)"
        value={remarks}
        onChange={(e) => setRemarks(e.target.value)}
        className="w-full border rounded px-3 py-2 text-sm"
      />

      <div className="flex gap-3">
        <button
          onClick={() => {
            setError(null);
            decide.mutate('approve');
          }}
          disabled={decide.isPending}
          className="bg-green-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
        >
          Approve and publish
        </button>
        <button
          onClick={reject}
          disabled={decide.isPending}
          className="border border-red-600 text-red-600 rounded px-4 py-2 text-sm disabled:opacity-50"
        >
          Reject
        </button>
      </div>
    </div>
  );
}
interface Approved {
  id: string;
  title: string;
  venue: string;
  startsAt: string;
  status: string;
}

function ApprovedList() {
  const q = useQuery({
    queryKey: ['approved-by-me'],
    queryFn: async () => (await api.get<Approved[]>('/approvals/mine')).data,
  });

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Events I approve</h2>
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}
      {q.data?.length === 0 && <p className="text-gray-600">No approved events yet.</p>}
      {q.data?.map((ev) => (
        <div key={ev.id} className="bg-white rounded-lg shadow p-4">
          <p className="font-medium">{ev.title}</p>
          <p className="text-sm text-gray-600">
            {formatIst(ev.startsAt)} · {ev.venue} · {ev.status.replace(/_/g, ' ').toLowerCase()}
          </p>
          <Link to={`/events/${ev.id}/manage`} className="text-sm text-blue-600">
            Manage event
          </Link>
        </div>
      ))}
    </div>
  );
}

export default function Approvals() {
  const q = useQuery({
    queryKey: ['pending-approvals'],
    queryFn: async () => (await api.get<Pending[]>('/approvals/pending')).data,
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">Approvals</h1>

      {q.isLoading && <p className="text-gray-600">Loading…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}

      {q.data && q.data.length === 0 && (
        <div className="bg-white rounded-lg shadow p-6 text-gray-600">
          <p className="font-medium text-gray-800">Nothing is waiting for approval</p>
        </div>
      )}

      {q.data?.map((item) => (
        <ApprovalCard key={item.approvalId} item={item} />
      ))}
            <ApprovedList />
    </div>
  );
}