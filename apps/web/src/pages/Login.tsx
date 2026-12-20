import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../hooks/useAuth';
import { api } from '../lib/api';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [notVerified, setNotVerified] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setNotVerified(false);
    setBusy(true);

    try {
      await login(email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        const code = err.response?.data?.code;

        if (status === 403 && code === 'EMAIL_NOT_VERIFIED') {
          setNotVerified(true);
          setError('Your email is not verified yet. Check your inbox for the link.');
        } else if (status === 401) {
          setError('Wrong email or password.');
        } else if (status === 403) {
          setError('Your account is inactive. Please contact the admin.');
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

  async function resendVerification() {
    setError(null);
    setInfo(null);
    try {
      await api.post('/auth/resend-verification', { email: email.trim() });
      setInfo('If your email is registered and unverified, a new link has been sent.');
    } catch {
      setError('Could not send the link. Please try again.');
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <form onSubmit={onSubmit} className="w-full max-w-sm bg-white rounded-lg shadow p-6 space-y-4">
        <h1 className="text-2xl font-semibold">Log in</h1>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {info && <p className="text-sm text-green-700">{info}</p>}

        <div>
          <label className="block text-sm mb-1" htmlFor="email">Email</label>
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
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full bg-blue-600 text-white rounded py-2 disabled:opacity-50"
        >
          {busy ? 'Logging in…' : 'Log in'}
        </button>

        {notVerified && (
          <button
            type="button"
            onClick={resendVerification}
            className="w-full border border-blue-600 text-blue-600 rounded py-2"
          >
            Send the verification link again
          </button>
        )}

        <div className="text-sm flex justify-between">
          <Link to="/forgot-password" className="text-blue-600">Forgot password?</Link>
          <Link to="/register" className="text-blue-600">Create account</Link>
        </div>
      </form>
    </div>
  );
}