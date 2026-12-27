import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth, type AuthUser } from '../hooks/useAuth';
import { errorMessage } from '../lib/utils';
import ActivityPoints from '../components/ActivityPoints';
import ProfileSections from '../components/ProfileSections';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [rollNo, setRollNo] = useState(user?.rollNo ?? '');
  const [departmentId, setDepartmentId] = useState(user?.departmentId ?? '');
  const [year, setYear] = useState(user?.year ? String(user.year) : '');
  const [message, setMessage] = useState('');

  const isStaff = !!(user?.roles.includes('FACULTY') || user?.roles.includes('ADMIN'));

  const departments = useQuery({
    queryKey: ['departments'],
    queryFn: async () =>
      (await api.get<{ id: string; name: string }[]>('/me/departments')).data,
  });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage('');
    try {
      const res = await api.patch<AuthUser>('/me', {
        name: name.trim(),
        rollNo: rollNo.trim() || undefined,
        departmentId: departmentId || undefined,
        year: year ? Number(year) : undefined,
      });
      updateUser(res.data);
      setRollNo(res.data.rollNo ?? '');
      setMessage('Profile saved.');
    } catch (err) {
      setMessage(errorMessage(err));
    }
  }

  const field = 'w-full border rounded px-3 py-2 text-sm';

  return (
    <div className="max-w-md space-y-4">
      <form onSubmit={onSubmit} className="space-y-4 bg-white rounded-lg shadow p-4">
        <h1 className="text-2xl font-semibold">My profile</h1>
        <p className="text-sm text-gray-600">{user?.email}</p>
        {!isStaff && <ActivityPoints />}

        <label className="block text-sm">
          Name
          <input required value={name} onChange={(e) => setName(e.target.value)} className={field} />
        </label>

        {!isStaff && (
          <>
            <label className="block text-sm">
              Roll number
              <input maxLength={20} value={rollNo} onChange={(e) => setRollNo(e.target.value)} className={field} />
            </label>
            <label className="block text-sm">
              Department
              <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={field}>
                <option value="">Select</option>
                {departments.data?.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Year
              <select value={year} onChange={(e) => setYear(e.target.value)} className={field}>
                <option value="">Select</option>
                {[1, 2, 3, 4].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </label>
          </>
        )}

        {message && <p className="text-sm text-gray-700">{message}</p>}
        <button type="submit" className="bg-blue-600 text-white rounded px-4 py-2 text-sm">
          Save
        </button>
      </form>

      <ProfileSections />
    </div>
  );
}