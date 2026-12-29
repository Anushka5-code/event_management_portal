import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Clock from './Clock';
import ThemeToggle from './ThemeToggle';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';



export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
    const teams = useQuery({
    queryKey: ['my-teams', user?.id],
    queryFn: async () => (await api.get<unknown[]>('/team-registrations/mine')).data,
    refetchInterval: 30000,
  });

  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `block px-3 py-2 rounded text-sm ${
      isActive ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-100'
    }`;

  return (
    <div className="min-h-screen flex bg-gray-50">
      <aside className="w-56 shrink-0 bg-white border-r p-4 flex flex-col sticky top-0 h-screen overflow-y-auto">
        <div className="text-lg font-semibold mb-6">Event Portal</div>

        <nav className="space-y-1 flex-1">
          <NavLink to="/" end className={linkClass}>
            Dashboard
          </NavLink>
          <NavLink to="/events" className={linkClass}>
            Events
          </NavLink>
          <NavLink to="/hackathons" className={linkClass}>
            Hackathons
          </NavLink>
          <NavLink to="/certificates" className={linkClass}>
            My certificates
          </NavLink>
          <NavLink to="/profile" className={linkClass}>
            My profile
          </NavLink>
          {!!teams.data?.length && (
          <NavLink to="/my-team" className={linkClass}>
           My Team
          </NavLink>
          )}
          <NavLink to="/activity" className={linkClass}>
  Activity log
</NavLink>
          {user?.canCreateEvents && (
            <NavLink to="/events/new" className={linkClass}>
              Create event
            </NavLink>
          )}
          {(user?.roles.includes('FACULTY') || user?.roles.includes('ADMIN')) && (
            <NavLink to="/approvals" className={linkClass}>
              Approvals
            </NavLink>
          )}
          {user?.roles.includes('ADMIN') && (
            <NavLink to="/admin" className={linkClass}>
              Admin
            </NavLink>
          )}
        </nav>

        <div className="border-t pt-4 space-y-2">
          <div className="text-sm">
            <div className="font-medium truncate">{user?.name}</div>
            <div className="text-gray-500 truncate">{user?.email}</div>
          </div>
          <button
            onClick={onLogout}
            className="w-full border rounded py-2 text-sm text-gray-700 hover:bg-gray-100"
          >
            Log out
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-6">
        <ThemeToggle />
        <Clock />
        <Outlet />
      </main>
    </div>
  );
}