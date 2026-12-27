import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { errorMessage, formatIst } from '../lib/utils';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  rollNo: string | null;
  roles: ('STUDENT' | 'FACULTY' | 'ADMIN')[];
  isActive: boolean;
  canCreateEvents: boolean;
  emailVerifiedAt: string | null;
}

interface UserList {
  items: AdminUser[];
  total: number;
  page: number;
  limit: number;
}

interface AuditItem {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  meta: unknown;
  createdAt: string;
  actor: { name: string; email: string } | null;
}

interface AuditList {
  items: AuditItem[];
  total: number;
  page: number;
  limit: number;
}

type Msg = { kind: 'ok' | 'error'; text: string };
type Act = { method: 'post' | 'patch'; url: string; data: unknown; ok: string };

function Pager({
  page,
  limit,
  total,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex items-center justify-between text-sm text-gray-600">
      <span>
        {total} total · page {page} of {pages}
      </span>
      <div className="flex gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="border rounded px-3 py-1 disabled:opacity-50"
        >
          Previous
        </button>
        <button
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
          className="border rounded px-3 py-1 disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </div>
  );
}

function UsersTab() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState<Msg | null>(null);

  const q = useQuery({
    queryKey: ['admin-users', search, page],
    queryFn: async () =>
      (
        await api.get<UserList>('/admin/users', {
          params: { search: search || undefined, page, limit: 15 },
        })
      ).data,
  });

  const act = useMutation({
    mutationFn: async (a: Act) =>
      (await api.request({ method: a.method, url: a.url, data: a.data })).data,
    onSuccess: (_d, a) => {
      setMessage({ kind: 'ok', text: a.ok });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-audit'] });
    },
    onError: (err) => setMessage({ kind: 'error', text: errorMessage(err) }),
  });

  function run(a: Act) {
    setMessage(null);
    act.mutate(a);
  }

  function roleAction(u: AdminUser, role: 'FACULTY' | 'ADMIN'): Act {
    const has = u.roles.includes(role);
    return {
      method: 'post',
      url: `/admin/users/${u.id}/roles`,
      data: { action: has ? 'revoke' : 'grant', role },
      ok: `${role.toLowerCase()} role ${has ? 'removed from' : 'given to'} ${u.email}.`,
    };
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setSearch(typed.trim());
        }}
        className="flex gap-2"
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Search by name or email"
          className="flex-1 border rounded px-3 py-2 text-sm"
        />
        <button type="submit" className="border border-blue-600 text-blue-600 rounded px-4 py-2 text-sm">
          Search
        </button>
      </form>

      {message && (
        <p className={`text-sm ${message.kind === 'ok' ? 'text-green-700' : 'text-red-600'}`}>
          {message.text}
        </p>
      )}
      {q.isLoading && <p className="text-gray-600 text-sm">Loading…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}
      {q.data && q.data.items.length === 0 && (
        <p className="text-sm text-gray-600">No users found.</p>
      )}

      <ul className="space-y-3">
        {q.data?.items.map((u) => (
          <li key={u.id} className="bg-white rounded-lg shadow p-4 space-y-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="font-medium">{u.name}</div>
                <div className="text-gray-500">
                  {u.email}
                  {u.rollNo ? ` · ${u.rollNo}` : ''}
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {u.roles.map((r) => (
                  <span key={r} className="rounded-full bg-blue-100 text-blue-700 px-2 py-0.5 text-xs">
                    {r.toLowerCase()}
                  </span>
                ))}
                {!u.isActive && (
                  <span className="rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-xs">
                    inactive
                  </span>
                )}
                {!u.canCreateEvents && (
                  <span className="rounded-full bg-orange-100 text-orange-700 px-2 py-0.5 text-xs">
                    cannot create events
                  </span>
                )}
                {!u.emailVerifiedAt && (
                  <span className="rounded-full bg-yellow-100 text-yellow-800 px-2 py-0.5 text-xs">
                    email not verified
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                disabled={act.isPending}
                onClick={() => run(roleAction(u, 'FACULTY'))}
                className="border rounded px-3 py-1 text-xs disabled:opacity-50"
              >
                {u.roles.includes('FACULTY') ? 'Remove Faculty' : 'Make Faculty'}
              </button>
              <button
                disabled={act.isPending}
                onClick={() => run(roleAction(u, 'ADMIN'))}
                className="border rounded px-3 py-1 text-xs disabled:opacity-50"
              >
                {u.roles.includes('ADMIN') ? 'Remove Admin' : 'Make Admin'}
              </button>
              <button
                disabled={act.isPending}
                onClick={() =>
                  run({
                    method: 'patch',
                    url: `/admin/users/${u.id}`,
                    data: { isActive: !u.isActive },
                    ok: `${u.email} is now ${u.isActive ? 'inactive' : 'active'}.`,
                  })
                }
                className="border border-red-600 text-red-600 rounded px-3 py-1 text-xs disabled:opacity-50"
              >
                {u.isActive ? 'Deactivate' : 'Activate'}
              </button>
              <button
                disabled={act.isPending}
                onClick={() =>
                  run({
                    method: 'patch',
                    url: `/admin/users/${u.id}`,
                    data: { canCreateEvents: !u.canCreateEvents },
                    ok: `${u.email} ${u.canCreateEvents ? 'can no longer create' : 'can now create'} events.`,
                  })
                }
                className="border rounded px-3 py-1 text-xs disabled:opacity-50"
              >
                {u.canCreateEvents ? 'Block event creation' : 'Allow event creation'}
              </button>
            </div>
          </li>
        ))}
      </ul>

      {q.data && (
        <Pager page={q.data.page} limit={q.data.limit} total={q.data.total} onPage={setPage} />
      )}
    </div>
  );
}

function AuditTab() {
  const [filter, setFilter] = useState('');
  const [typed, setTyped] = useState('');
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ['admin-audit', filter, page],
    queryFn: async () =>
      (
        await api.get<AuditList>('/admin/audit-log', {
          params: { action: filter || undefined, page, limit: 20 },
        })
      ).data,
  });

  function metaText(meta: unknown): string {
    if (meta === null || meta === undefined) return '';
    const s = JSON.stringify(meta);
    return s.length > 160 ? `${s.slice(0, 160)}…` : s;
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setFilter(typed.trim());
        }}
        className="flex gap-2"
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Filter by action, for example certificate or role"
          className="flex-1 border rounded px-3 py-2 text-sm"
        />
        <button type="submit" className="border border-blue-600 text-blue-600 rounded px-4 py-2 text-sm">
          Filter
        </button>
      </form>

      {q.isLoading && <p className="text-gray-600 text-sm">Loading…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}
      {q.data && q.data.items.length === 0 && (
        <p className="text-sm text-gray-600">No entries found.</p>
      )}

      <ul className="bg-white rounded-lg shadow divide-y text-sm">
        {q.data?.items.map((a) => (
          <li key={a.id} className="p-3 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{a.action}</span>
              <span className="text-gray-500">{formatIst(a.createdAt)}</span>
            </div>
            <div className="text-gray-600">
              By {a.actor ? `${a.actor.name} (${a.actor.email})` : 'unknown'} · {a.entity}
              {a.entityId ? ` ${a.entityId.slice(0, 8)}…` : ''}
            </div>
            {metaText(a.meta) && (
              <div className="text-xs text-gray-500 font-mono break-all">{metaText(a.meta)}</div>
            )}
          </li>
        ))}
      </ul>

      {q.data && (
        <Pager page={q.data.page} limit={q.data.limit} total={q.data.total} onPage={setPage} />
      )}
    </div>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'users' | 'audit'>('users');

  if (!user?.roles.includes('ADMIN')) {
    return <p className="text-sm text-gray-700">Only an Admin can open this page.</p>;
  }

  const tabClass = (t: 'users' | 'audit') =>
    `px-4 py-2 text-sm font-medium border-b-2 ${
      tab === t
        ? 'border-blue-600 text-blue-600'
        : 'border-transparent text-gray-600 hover:text-gray-900'
    }`;

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">Admin</h1>

      <div className="border-b flex gap-2" role="tablist">
        <button role="tab" aria-selected={tab === 'users'} className={tabClass('users')} onClick={() => setTab('users')}>
          Users
        </button>
        <button role="tab" aria-selected={tab === 'audit'} className={tabClass('audit')} onClick={() => setTab('audit')}>
          Activity Log
        </button>
      </div>

      {tab === 'users' ? <UsersTab /> : <AuditTab />}
    </div>
  );
}