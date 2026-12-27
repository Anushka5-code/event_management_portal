import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';

interface Row {
  id: string;
  title: string;
  note?: string;
}

function List({ title, url, map }: { title: string; url: string; map: (data: any[]) => Row[] }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['profile-list', url, user?.id],
    queryFn: async () => map((await api.get<any[]>(url)).data),
  });

  return (
    <section className="bg-white rounded-lg shadow p-4 space-y-2 text-sm">
      <h2 className="font-semibold">{title}</h2>
      {q.data?.length === 0 && <p className="text-gray-600">Nothing yet.</p>}
      {q.data?.map((r) => (
        <p key={r.id}>
          <Link to={`/events/${r.id}`} className="text-blue-600">{r.title}</Link>
          {r.note && <span className="text-gray-500"> · {r.note.toLowerCase()}</span>}
        </p>
      ))}
    </section>
  );
}

export default function ProfileSections() {
  const { user } = useAuth();
  const isFaculty = user?.roles.includes('FACULTY');
  const isAdmin = user?.roles.includes('ADMIN');

  return (
    <div className="space-y-4">
      {!isAdmin && !isFaculty && (
        <List
          title="As a participant"
          url="/me/registrations"
          map={(d) => d.map((r) => ({ id: r.event.id, title: r.event.title, note: r.status }))}
        />
      )}
      <List
        title="As an organizer"
        url="/events/organizing"
        map={(d) => d.map((e) => ({ id: e.id, title: e.title, note: e.myRole }))}
      />
      {(isFaculty || isAdmin) && (
        <List title="Events I approve" url="/me/approving" map={(d) => d} />
      )}
      {isAdmin && (
        <Link to="/admin" className="text-blue-600 text-sm">Go to the Admin page</Link>
      )}
    </div>
  );
}