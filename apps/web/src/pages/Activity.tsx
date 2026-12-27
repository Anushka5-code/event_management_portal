import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { errorMessage, formatIst } from '../lib/utils';

interface Row {
  id: string;
  action: string;
  detail: string;
  createdAt: string;
}

// Turns "event:submit" into "Event submit".
function readable(action: string): string {
  const text = action.replace(/[:-]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function Activity() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['activity', user?.id],
    queryFn: async () => (await api.get<Row[]>('/me/activity')).data,
  });

  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold">Activity log</h1>
      {q.isLoading && <p className="text-gray-600">Loading…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}
      {q.data?.length === 0 && <p className="text-gray-600">No activity yet.</p>}
      <ul className="bg-white rounded-lg shadow divide-y text-sm">
        {q.data?.map((r) => (
          <li key={r.id} className="p-3 flex justify-between gap-3">
            <span>
              <strong>{readable(r.action)}</strong> · {r.detail}
            </span>
            <span className="text-gray-500 shrink-0">{formatIst(r.createdAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}