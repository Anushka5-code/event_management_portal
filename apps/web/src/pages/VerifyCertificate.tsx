import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { api } from '../lib/api';
import { errorMessage, formatIst } from '../lib/utils';

interface Result {
  valid: boolean;
  status: 'ISSUED' | 'REVOKED';
  name: string;
  event: string;
  date: string;
  type: 'PARTICIPANT' | 'WINNER' | 'VOLUNTEER' | 'ORGANIZER';
}

const TYPE_LABEL: Record<Result['type'], string> = {
  PARTICIPANT: 'Participation',
  WINNER: 'Winner',
  VOLUNTEER: 'Volunteer',
  ORGANIZER: 'Organizer',
};

export default function VerifyCertificate() {
  const { code = '' } = useParams();

  const q = useQuery({
    queryKey: ['verify', code],
    enabled: code !== '',
    retry: false,
    queryFn: async () => (await api.get<Result>(`/verify/${encodeURIComponent(code)}`)).data,
  });

  const notFound = q.isError && axios.isAxiosError(q.error) && q.error.response?.status === 404;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="w-full max-w-md bg-white rounded-lg shadow p-6 space-y-4">
        <h1 className="text-2xl font-semibold">Certificate check</h1>

        {q.isLoading && <p className="text-gray-600">Checking…</p>}

        {notFound && (
          <div className="rounded border border-red-300 bg-red-50 p-4">
            <p className="font-semibold text-red-700">Not found</p>
            <p className="text-sm text-red-700 mt-1">
              No certificate matches this code. Please check the code and try again.
            </p>
          </div>
        )}

        {q.isError && !notFound && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}

        {q.data && (
          <>
            <div
              className={`rounded border p-4 ${
                q.data.valid ? 'border-green-300 bg-green-50' : 'border-red-300 bg-red-50'
              }`}
            >
              <p className={`font-semibold ${q.data.valid ? 'text-green-700' : 'text-red-700'}`}>
                {q.data.valid ? 'Valid certificate' : 'This certificate has been revoked'}
              </p>
            </div>

            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-gray-500">Name</dt>
                <dd className="font-medium">{q.data.name}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Event</dt>
                <dd className="font-medium">{q.data.event}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Date</dt>
                <dd>{formatIst(q.data.date)}</dd>
              </div>
              <div>
                <dt className="text-gray-500">Type</dt>
                <dd>{TYPE_LABEL[q.data.type]}</dd>
              </div>
            </dl>
          </>
        )}

        <p className="text-xs text-gray-500">
          Only the name, event, date and type are shown. No other personal details are public.
        </p>
        <Link to="/login" className="block text-center text-blue-600 text-sm">
          Go to the portal
        </Link>
      </div>
    </div>
  );
}