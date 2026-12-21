import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';
import { extractToken } from '../lib/token';

type State =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'ok'; text: string }
  | { kind: 'error'; text: string };

export default function Checkin() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const linkToken = params.get('t') ?? '';
  const [manual, setManual] = useState('');
  const [state, setState] = useState<State>(linkToken ? { kind: 'busy' } : { kind: 'idle' });
  const sent = useRef(false);

  async function send(token: string) {
    setState({ kind: 'busy' });
    try {
      const res = await api.post<{ result: 'MARKED' | 'ALREADY_MARKED' }>(
        `/events/${id}/checkin`,
        { token },
      );
      setState({
        kind: 'ok',
        text:
          res.data.result === 'MARKED'
            ? 'Your attendance is marked. Thank you!'
            : 'Your attendance was already marked.',
      });
    } catch (err) {
      setState({ kind: 'error', text: errorMessage(err) });
    }
  }

  // The guard makes sure React StrictMode sends only one request.
  useEffect(() => {
    if (linkToken && !sent.current) {
      sent.current = true;
      void send(linkToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(extractToken(manual));
  }

  return (
    <div className="max-w-md space-y-4">
      <Link to={`/events/${id}`} className="text-blue-600 text-sm">
        ← Event page
      </Link>
      <h1 className="text-2xl font-semibold">Check in</h1>

      {state.kind === 'busy' && <p className="text-gray-600">Checking you in…</p>}
      {state.kind === 'ok' && <p className="text-green-700">{state.text}</p>}
      {state.kind === 'error' && <p className="text-sm text-red-600">{state.text}</p>}

      {state.kind !== 'ok' && (
        <form onSubmit={onSubmit} className="bg-white rounded-lg shadow p-4 space-y-3">
          <p className="text-sm text-gray-600">
            Scan the code on the organizer's screen. If it did not open by itself, paste the link
            or the code here.
          </p>
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            required
            placeholder="Link or code"
            className="w-full border rounded px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={state.kind === 'busy'}
            className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
          >
            Check in
          </button>
        </form>
      )}
    </div>
  );
}