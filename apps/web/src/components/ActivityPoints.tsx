import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';

export default function ActivityPoints() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['points', user?.id],
    queryFn: async () => (await api.get<{ points: number }>('/me/points')).data,
  });

  if (!q.data) return null;
  return (
    <p className="text-sm text-gray-700">
      Activity points: <strong>{q.data.points}</strong>
    </p>
  );
}