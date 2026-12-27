import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';

type Status = 'loading' | 'success' | 'error';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');

  const [status, setStatus] = useState<Status>(token ? 'loading' : 'error');
  const [reason, setReason] = useState('The link has no token.');

  // A token works only once, so send the request only once.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;

    api
      .post('/auth/verify-email', { token })
      .then(() => setStatus('success'))
      .catch((err) => {
        setReason(errorMessage(err));
        setStatus('error');
      });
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
            <h1 className="text-2xl font-semibold">Could not verify</h1>
            <p className="text-sm text-red-600">{reason}</p>
            <p className="text-sm text-gray-700">Only the newest email link works.</p>
            <Link to="/login" className="block text-blue-600 text-sm">
              Back to log in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}