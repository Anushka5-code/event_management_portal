import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../hooks/useAuth';
import { errorMessage } from '../lib/utils';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';


export default function Register() {
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rollNo, setRollNo] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [year, setYear] = useState('');
  const departments = useQuery({
    queryKey: ['signup-departments'],
    queryFn: async () =>
      (await api.get<{ id: string; name: string }[]>('/auth/departments')).data,
  });
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 10 || password.length > 128) {
      setError('Password must be between 10 and 128 characters.');
      return;
    }

    setBusy(true);
    try {
          await register(name.trim(), email.trim(), password, {
        rollNo: rollNo.trim() || undefined,
        departmentId: departmentId || undefined,
        year: year ? Number(year) : undefined,
      });
      setDone(true);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        if (status === 409) {
       setError(errorMessage(err));
        } else if (status === 400) {
          setError('Please use your college email and check all fields.');
        } else if (status === 429) {
          setError('Too many attempts. Please wait a minute and try again.');
        } else {
          setError('Something went wrong. Please try again.');
        }
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="w-full max-w-sm bg-white rounded-lg shadow p-6 space-y-4">
          <h1 className="text-2xl font-semibold">Check your email</h1>
          <p className="text-sm text-gray-700">
            We sent a verification link to <strong>{email}</strong>. Click it to activate your
            account. The link works for 24 hours.
          </p>
          <Link to="/login" className="block text-center text-blue-600 text-sm">
            Back to log in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm bg-white rounded-lg shadow p-6 space-y-4">
        <h1 className="text-2xl font-semibold">Create account</h1>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div>
          <label className="block text-sm mb-1" htmlFor="name">Name</label>
          <input
            id="name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border rounded px-3 py-2"
          />
        </div>

        <div>
          <label className="block text-sm mb-1" htmlFor="email">College email</label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border rounded px-3 py-2"
          />
        </div>

        <div>
          <label className="block text-sm mb-1" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full border rounded px-3 py-2"
          />
          <p className="text-xs text-gray-500 mt-1">10 to 128 characters.</p>
        </div>
        <div>
          <label className="block text-sm mb-1" htmlFor="rollNo">Roll number (students)</label>
          <input
            id="rollNo"
            maxLength={20}
            value={rollNo}
            onChange={(e) => setRollNo(e.target.value)}
            className="w-full border rounded px-3 py-2"
          />
        </div>
                <p className="text-sm font-medium">Student details (faculty can leave these empty)</p>
        <input placeholder="Roll number" maxLength={20} value={rollNo}
          onChange={(e) => setRollNo(e.target.value)} className="w-full border rounded px-3 py-2" />
        <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}
          className="w-full border rounded px-3 py-2">
          <option value="">Department</option>
          {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={year} onChange={(e) => setYear(e.target.value)}
          className="w-full border rounded px-3 py-2">
          <option value="">Year</option>
          {[1, 2, 3, 4].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button
          type="submit"
          disabled={busy}
          className="w-full bg-blue-600 text-white rounded py-2 disabled:opacity-50"
        >
          {busy ? 'Creating…' : 'Create account'}
        </button>

        <p className="text-sm text-center">
          Already have an account? <Link to="/login" className="text-blue-600">Log in</Link>
        </p>
      </form>
    </div>
  );
}