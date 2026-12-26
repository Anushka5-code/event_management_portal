import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { errorMessage, formatIst } from '../lib/utils';

interface Item {
  id: string;
  payload: { message: string; link: string | null };
  readAt: string | null;
  createdAt: string;
}

export default function Notifications() {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ['notifications', user?.id];
  const q = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await api.get<{ items: Item[]; unread: number }>('/me/notifications')).data,
  });

    const posters = useQuery({
    queryKey: ['notification-posters', user?.id],
    queryFn: async () =>
      (await api.get<Record<string, string>>('/me/notifications/posters')).data,
  });
  async function mark(path: string) {
    await api.post(`/me/notifications/${path}`);
    await client.invalidateQueries({ queryKey: key });
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Notifications</h1>
        {!!q.data?.unread && (
          <button onClick={() => mark('read-all')} className="text-sm text-blue-600">
            Mark all as read
          </button>
        )}
      </div>

      {q.isLoading && <p className="text-gray-600">Loading…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}
      {q.data?.items.length === 0 && <p className="text-gray-600">No notifications yet.</p>}

      {q.data?.items.map((n) => (
        <div
          key={n.id}
          className={`rounded-lg shadow p-4 ${n.readAt ? 'bg-white' : 'bg-blue-50'}`}
        >
                    {posters.data?.[n.payload.link?.split('/')[2] ?? ''] && (
            <img
              src={posters.data[n.payload.link?.split('/')[2] ?? '']}
              alt=""
              className="w-20 h-20 object-cover rounded float-right ml-3"
            />
          )}
          <p>{n.payload.message}</p>
          <p className="text-xs text-gray-500">{formatIst(n.createdAt)}</p>
          <div className="flex gap-4 text-sm text-blue-600 mt-1">
            {n.payload.link && (
              <Link to={n.payload.link} onClick={() => mark(`${n.id}/read`)}>
                Open
              </Link>
            )}
            {!n.readAt && <button onClick={() => mark(`${n.id}/read`)}>Mark as read</button>}
          </div>
        </div>
      ))}
    </div>
  );
}