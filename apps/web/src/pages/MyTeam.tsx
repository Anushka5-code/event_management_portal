import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { errorMessage } from '../lib/utils';

interface Team {
  id: string;
  name: string;
  eventId: string;
  eventTitle: string;
  isLeader: boolean;
  myStatus: string;
  members: { name: string; status: string; leader: boolean }[];
}

const label: Record<string, string> = {
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  DECLINED: 'Declined',
};

export default function MyTeam() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['my-teams', user?.id],
    queryFn: async () => (await api.get<Team[]>('/team-registrations/mine')).data,
  });

  const action = useMutation({
    mutationFn: async (a: { teamId: string; accept?: boolean }) =>
      a.accept === undefined
        ? api.delete(`/team-registrations/${a.teamId}`)
        : api.post(`/team-registrations/${a.teamId}/respond`, { accept: a.accept }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-teams'] });
      qc.invalidateQueries({ queryKey: ['my-registrations'] });
    },
  });

  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold">My Team</h1>
      {q.isLoading && <p className="text-gray-600">Loading…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}
      {action.isError && <p className="text-sm text-red-600">{errorMessage(action.error)}</p>}
      {q.data?.length === 0 && <p className="text-gray-600">You are not in any team.</p>}

      {q.data?.map((t) => (
        <div key={t.id} className="bg-white rounded-lg shadow p-4 space-y-2">
          <h2 className="font-semibold">{t.name}</h2>
          <Link to={`/events/${t.eventId}`} className="text-sm text-blue-600">
            {t.eventTitle}
          </Link>
          <ul className="text-sm space-y-1">
            {t.members.map((m, i) => (
              <li key={i} className="flex justify-between">
                <span>
                  {m.name}
                  {m.leader ? ' (Leader)' : ''}
                </span>
                <span className="text-gray-500">{label[m.status] ?? m.status}</span>
              </li>
            ))}
          </ul>

          {t.myStatus === 'PENDING' && (
            <div className="flex gap-3">
              <button
                disabled={action.isPending}
                onClick={() => action.mutate({ teamId: t.id, accept: true })}
                className="bg-green-600 text-white rounded px-4 py-2 text-sm"
              >
                Approve
              </button>
              <button
                disabled={action.isPending}
                onClick={() => action.mutate({ teamId: t.id, accept: false })}
                className="border border-red-600 text-red-600 rounded px-4 py-2 text-sm"
              >
                Decline
              </button>
            </div>
          )}
          {t.isLeader && (
            <button
              disabled={action.isPending}
              onClick={() => {
                if (window.confirm(`Cancel team "${t.name}"?`)) action.mutate({ teamId: t.id });
              }}
              className="text-sm text-red-600"
            >
              Cancel team
            </button>
          )}
        </div>
      ))}
    </div>
  );
}