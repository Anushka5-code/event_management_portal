import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth, type AuthUser } from '../hooks/useAuth';
import { errorMessage } from '../lib/utils';
import { toJpeg } from '../components/PosterInput';
import ProfileSections from '../components/ProfileSections';

const field = 'w-full border rounded px-3 py-2 text-sm';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const client = useQueryClient();
  const isStaff = !!(user?.roles.includes('FACULTY') || user?.roles.includes('ADMIN'));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '', rollNo: '', departmentId: '', year: '', bio: '', avatar: '',
  });

  const profile = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: async () => (await api.get<AuthUser>('/me')).data,
  });
  const departments = useQuery({
    queryKey: ['departments'],
    queryFn: async () =>
      (await api.get<{ id: string; name: string }[]>('/me/departments')).data,
  });
  const stats = useQuery({
    queryKey: ['profile-stats', user?.id],
    enabled: !isStaff,
    queryFn: async () => ({
      events: (await api.get<unknown[]>('/me/registrations')).data.length,
      certificates: (await api.get<unknown[]>('/me/certificates')).data.length,
      points: (await api.get<{ points: number }>('/me/points')).data.points,
    }),
  });

  const me = profile.data;
  if (!me) return <p className="text-gray-600">Loading…</p>;

  function startEdit() {
    if (!me) return;
    setError('');
    setForm({
      name: me.name,
      rollNo: me.rollNo ?? '',
      departmentId: me.departmentId ?? '',
      year: me.year ? String(me.year) : '',
      bio: me.bio ?? '',
      avatar: me.avatar ?? '',
    });
    setEditing(true);
  }

  const set = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await api.patch<AuthUser>('/me', {
        name: form.name.trim(),
        rollNo: form.rollNo.trim() || undefined,
        departmentId: form.departmentId || undefined,
        year: form.year ? Number(form.year) : undefined,
        bio: form.bio.trim(),
        avatar: form.avatar || null,
      });
      updateUser(res.data);
      client.setQueryData(['profile', user?.id], res.data);
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const photo = editing ? form.avatar : me.avatar;
  const department = departments.data?.find((d) => d.id === me.departmentId)?.name;
  const details = [
    ['Email', me.email],
    ['Role', me.roles.join(', ').toLowerCase()],
    ...(isStaff
      ? []
      : [
          ['Roll number', me.rollNo],
          ['Department', department],
          ['Year', me.year],
        ]),
  ];

  return (
    <div className="max-w-2xl space-y-4">
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="h-28 bg-gradient-to-r from-blue-600 to-indigo-500" />
        <div className="px-6 pb-6">
          {photo ? (
            <img src={photo} alt="Profile" className="-mt-12 w-24 h-24 rounded-full object-cover border-4 border-white" />
          ) : (
            <div className="-mt-12 w-24 h-24 rounded-full border-4 border-white bg-gray-200 flex items-center justify-center text-3xl font-semibold text-gray-600">
              {me.name.charAt(0).toUpperCase()}
            </div>
          )}

          <div className="flex items-center gap-3 mt-3">
            <h1 className="text-2xl font-semibold">{me.name}</h1>
            {!editing && (
              <button onClick={startEdit} className="text-2xl font-semibold text-blue-600">
                ✏️ Edit
              </button>
            )}
          </div>

          {!editing ? (
            <>
              {me.bio && <p className="text-gray-700 mt-1">{me.bio}</p>}
              {stats.data && (
                <div className="flex gap-8 mt-4 text-center text-sm">
                  <div><p className="text-xl font-semibold">{stats.data.events}</p>Events</div>
                  <div><p className="text-xl font-semibold">{stats.data.certificates}</p>Certificates</div>
                  <div><p className="text-xl font-semibold">{stats.data.points}</p>Points</div>
                </div>
              )}
              <dl className="mt-4 space-y-1 text-sm">
                {details.map(([label, value]) => (
                  <div key={String(label)} className="flex gap-2">
                    <dt className="w-28 text-gray-500">{label}</dt>
                    <dd>{value || 'Not added'}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <form onSubmit={save} className="mt-4 space-y-3 text-sm">
              <label className="block">
                Profile photo
                <input type="file" accept="image/jpeg,image/png" className="block mt-1"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void toJpeg(file, 400).then((v) => set('avatar', v));
                  }} />
              </label>
              {form.avatar && (
                <button type="button" onClick={() => set('avatar', '')} className="text-red-600">
                  Remove photo
                </button>
              )}
              <input required placeholder="Name" value={form.name} onChange={(e) => set('name', e.target.value)} className={field} />
              <input maxLength={160} placeholder="About me" value={form.bio} onChange={(e) => set('bio', e.target.value)} className={field} />
              {!isStaff && (
                <>
                  <input maxLength={20} placeholder="Roll number" value={form.rollNo} onChange={(e) => set('rollNo', e.target.value)} className={field} />
                  <select value={form.departmentId} onChange={(e) => set('departmentId', e.target.value)} className={field}>
                    <option value="">Department</option>
                    {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <select value={form.year} onChange={(e) => set('year', e.target.value)} className={field}>
                    <option value="">Year</option>
                    {[1, 2, 3, 4].map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </>
              )}
              {error && <p className="text-red-600">{error}</p>}
              <div className="flex gap-3">
                <button type="submit" className="bg-blue-600 text-white rounded px-4 py-2">Save</button>
                <button type="button" onClick={() => setEditing(false)} className="border rounded px-4 py-2">Cancel</button>
              </div>
            </form>
          )}
        </div>
      </div>

      <ProfileSections />
    </div>
  );
}