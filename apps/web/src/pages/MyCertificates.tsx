import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage, formatIst } from '../lib/utils';
import { downloadPdf, DownloadError } from '../lib/download';

interface MyCert {
  id: string;
  code: string;
  type: 'PARTICIPANT' | 'WINNER' | 'VOLUNTEER' | 'ORGANIZER';
  status: 'ISSUED' | 'REVOKED';
  issuedAt: string;
  revokedAt: string | null;
  event: { id: string; title: string; startsAt: string };
  feedbackNeeded: boolean;
}

const TYPE_LABEL: Record<MyCert['type'], string> = {
  PARTICIPANT: 'Participation',
  WINNER: 'Winner',
  VOLUNTEER: 'Volunteer',
  ORGANIZER: 'Organizer',
};

function CertCard({ cert }: { cert: MyCert }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setError(null);
    setBusy(true);
    try {
      await downloadPdf(cert.id, `certificate-${cert.type.toLowerCase()}.pdf`);
    } catch (err) {
      setError(err instanceof DownloadError ? err.message : 'Could not download the certificate.');
    } finally {
      setBusy(false);
    }
  }

  const revoked = cert.status === 'REVOKED';

  return (
    <div className="bg-white rounded-lg shadow p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{cert.event.title}</p>
          <p className="text-sm text-gray-600">
            {TYPE_LABEL[cert.type]} certificate · event on {formatIst(cert.event.startsAt)}
          </p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            revoked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
          }`}
        >
          {revoked ? 'Revoked' : 'Valid'}
        </span>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {revoked ? (
        <p className="text-sm text-red-700">This certificate was revoked and can no longer be used.</p>
      ) : cert.feedbackNeeded ? (
        <div className="text-sm space-y-2">
          <p className="text-gray-700">Please give feedback to download this certificate.</p>
          <Link
            to={`/events/${cert.event.id}/feedback`}
            className="inline-block bg-blue-600 text-white rounded px-4 py-2 text-sm"
          >
            Give feedback
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={download}
            disabled={busy}
            className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
          >
            {busy ? 'Preparing…' : 'Download PDF'}
          </button>
          <Link to={`/verify/${cert.code}`} className="text-blue-600 text-sm">
            Open the public check page
          </Link>
        </div>
      )}
    </div>
  );
}

export default function MyCertificates() {
  const q = useQuery({
    queryKey: ['my-certificates'],
    queryFn: async () => (await api.get<MyCert[]>('/me/certificates')).data,
  });

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-2xl font-semibold">My certificates</h1>

      {q.isLoading && <p className="text-gray-600">Loading…</p>}
      {q.isError && <p className="text-sm text-red-600">{errorMessage(q.error)}</p>}

      {q.data && q.data.length === 0 && (
        <div className="bg-white rounded-lg shadow p-6 text-gray-600">
          <p className="font-medium text-gray-800">No certificates yet</p>
          <p className="text-sm mt-1">
            Certificates appear here after an event you attended is completed and the organizer
            generates them.
          </p>
        </div>
      )}

           {q.data && q.data.length > 0 &&
        [
          { title: 'As a participant', types: ['PARTICIPANT', 'WINNER'] },
          { title: 'As an organizer or volunteer', types: ['ORGANIZER', 'VOLUNTEER'] },
        ].map((group) => {
          const list = q.data.filter((c) => group.types.includes(c.type));
          return (
            <section key={group.title} className="space-y-3">
              <h2 className="font-semibold">{group.title}</h2>
              {list.length === 0 && <p className="text-sm text-gray-600">None yet.</p>}
              {list.map((c) => (
                <CertCard key={c.id} cert={c} />
              ))}
            </section>
          );
        })}
    </div>
  );
}