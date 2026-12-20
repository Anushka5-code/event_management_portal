import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';

type Status = 'loading' | 'success' | 'error';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');

  const [status, setStatus] = useState<Status>(token ? 'loading' : 'error');

  // A verification token works only once. React StrictMode runs effects twice
  // in development, so this guard makes sure we send the request only once.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;

    api
      .post('/auth/verify-email', { token })
      .then(() => setStatus('success'))
      .catch(() => setStatus('error'));
  }, [token]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="w-full max-w-sm bg-white rounded-lg shadow p-6 space-y-4 text-center">
        {status === 'loading' && <p className="text-gray-700">Verifying your email…</p>}

        {status === 'success' && (
          <>
            <h1 className="text-2xl font-semibold">Email verified</h1>
            <p className="text-sm text-gray-700">Your account is active. You can log in now.</p>
            <Link to="/login" className="block bg-blue-600 text-white rounded py-2">
              Go to log in
            </Link>
          </>
        )}

        {status === 'error' && (
          <>
            <h1 className="text-2xl font-semibold">Link not valid</h1>
            <p className="text-sm text-gray-700">
              This link is invalid, already used, or expired. Log in to get a new link.
            </p>
            <Link to="/login" className="block text-blue-600 text-sm">
              Back to log in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}