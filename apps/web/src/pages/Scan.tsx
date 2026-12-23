import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';
import { extractToken } from '../lib/token';
import QrScanner from '../components/QrScanner';

type State =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'ok'; text: string }
  | { kind: 'error'; text: string };

export default function Scan() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const linkToken = params.get('t') ?? '';
  const [manual, setManual] = useState('');
  const [state, setState] = useState<State>(linkToken ? { kind: 'busy' } : { kind: 'idle' });
  const sent = useRef(false);
  const [camera, setCamera] = useState(false);
  const busy = useRef(false);

  function onCamera(text: string): boolean {
    if (busy.current) return false;
    busy.current = true;
    void send(extractToken(text)).finally(() => {
      busy.current = false;
    });
    return true;
  }
  async function send(token: string) {
    setState({ kind: 'busy' });
    try {
      const res = await api.post<{ name: string; result: 'MARKED' | 'ALREADY_MARKED' }>(
        `/events/${id}/scan`,
        { token },
      );
      setState({
        kind: 'ok',
        text:
          res.data.result === 'MARKED'
            ? `${res.data.name} is marked present.`
            : `${res.data.name} was already marked present.`,
      });
    } catch (err) {
      setState({ kind: 'error', text: errorMessage(err) });
    }
  }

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
    setManual('');
  }

  return (
    <div className="max-w-md space-y-4">
      <Link to={`/events/${id}/manage`} className="text-blue-600 text-sm">
        ← Manage event
      </Link>
      <h1 className="text-2xl font-semibold">Scan a student</h1>

      {state.kind === 'busy' && <p className="text-gray-600">Checking…</p>}
      {state.kind === 'ok' && <p className="text-green-700">{state.text}</p>}
      {state.kind === 'error' && <p className="text-sm text-red-600">{state.text}</p>}
      <button
        type="button"
        onClick={() => setCamera(!camera)}
        className="bg-blue-600 text-white rounded px-4 py-2 text-sm"
      >
        {camera ? 'Stop camera' : 'Start camera'}
      </button>
      {camera && <QrScanner onCode={onCamera} />}
      <form onSubmit={onSubmit} className="bg-white rounded-lg shadow p-4 space-y-3">
        <p className="text-sm text-gray-600">
         If the camera does not work, paste the student's link or code here.
        </p>
        <input
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          required
          placeholder="Student link or code"
          className="w-full border rounded px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={state.kind === 'busy'}
          className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
        >
          Mark present
        </button>
      </form>
    </div>
  );
}