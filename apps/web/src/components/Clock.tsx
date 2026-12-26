import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const timeFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export default function Clock() {
  const { user } = useAuth();
  const [now, setNow] = useState(new Date());

  const notes = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: async () => (await api.get('/me/notifications')).data,
    refetchInterval: 30000,
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-col items-end gap-1 text-sm text-gray-600 mb-4">
      <Link to="/notifications" aria-label="Notifications" className="relative text-2xl">
        🔔
        {!!notes.data?.unread && (
          <span className="absolute -top-1 -right-2 bg-red-600 text-white text-xs rounded-full px-1.5">
            {notes.data.unread}
          </span>
        )}
      </Link>
      <div>📅 {dateFormat.format(now)}</div>
      <div>🕒 {timeFormat.format(now)}</div>
    </div>
  );
}