import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { errorMessage, formatIst, type EventDetailData } from '../lib/utils';
import { fromEvent, toPayload } from '../lib/eventForm';
import StatusBadge from '../components/StatusBadge';
import EventForm from '../components/EventForm';

interface Approval {
  id: string;
  approverId: string;
  decision: 'PENDING' | 'APPROVED' | 'REJECTED';
  remarks: string | null;
  decidedAt: string | null;
  createdAt: string;
}

type Managed = EventDetailData & {
  coordinatorsCanAddVolunteers: boolean;
  coordinatorsCanManageCertificates: boolean;
  approvals?: Approval[];
};

interface Member {
  userId: string;
  name: string;
  email: string;
  role: 'OWNER' | 'COORDINATOR' | 'VOLUNTEER';
  addedAt: string;
}

type Msg = { kind: 'ok' | 'error'; text: string };

type Action = {
  method: 'post' | 'patch' | 'delete';
  url: string;
  data?: unknown;
  ok: string;
  after?: () => void;
};

export default function ManageEvent() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = user?.roles.includes('ADMIN') ?? false;

  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<Msg | null>(null);
  const [approverEmail, setApproverEmail] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'COORDINATOR' | 'VOLUNTEER'>('VOLUNTEER');

  const eventQ = useQuery({
    queryKey: ['event', id],
    enabled: id !== '',
    queryFn: async () => (await api.get<Managed>(`/events/${id}`)).data,
  });
  const ev = eventQ.data;
  const hasAccess = !!ev && (ev.myRole !== null || ev.isApprover || isAdmin);

  const teamQ = useQuery({
    queryKey: ['team', id],
    enabled: hasAccess,
    queryFn: async () => (await api.get<Member[]>(`/events/${id}/team`)).data,
  });

  const act = useMutation({
    mutationFn: async (a: Action) =>
      (await api.request({ method: a.method, url: a.url, data: a.data })).data,
    onSuccess: (_d, a) => {
      setMessage({ kind: 'ok', text: a.ok });
      a.after?.();
      qc.invalidateQueries({ queryKey: ['event', id] });
      qc.invalidateQueries({ queryKey: ['team', id] });
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['organizing'] });
      qc.invalidateQueries({ queryKey: ['pending-approvals'] });
    },
    onError: (err) => setMessage({ kind: 'error', text: errorMessage(err) }),
  });

  function run(a: Action) {
    setMessage(null);
    act.mutate(a);
  }

  if (eventQ.isLoading) return <p className="text-gray-600">Loading event…</p>;
  if (eventQ.isError || !ev) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-red-600">{errorMessage(eventQ.error, 'This event was not found.')}</p>
        <Link to="/events" className="text-blue-600 text-sm">Back to events</Link>
      </div>
    );
  }
  if (!hasAccess) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-gray-700">You do not have access to manage this event.</p>
        <Link to={`/events/${ev.id}`} className="text-blue-600 text-sm">Back to the event page</Link>
      </div>
    );
  }

  const st = ev.status;
  const isOwner = ev.myRole === 'OWNER';
  const canAct = isOwner || isAdmin;
  const runsEvent =
    ev.isApprover &&
    ['PUBLISHED', 'REGISTRATION_CLOSED', 'COMPLETED', 'CERTIFICATES_ISSUED'].includes(st);
  const canRun =
    ev.myRole === 'OWNER' || ev.myRole === 'COORDINATOR' || isAdmin || runsEvent;
  const canEdit =
    (ev.myRole === 'OWNER' || ev.myRole === 'COORDINATOR' || isAdmin) &&
    (st === 'DRAFT' || st === 'REJECTED');
  const canSubmit = canAct && st === 'DRAFT';
  const canCancel =
    (canAct || runsEvent) && !['COMPLETED', 'CERTIFICATES_ISSUED', 'CANCELLED'].includes(st);
  const canComplete = (canAct || runsEvent) && (st === 'PUBLISHED' || st === 'REGISTRATION_CLOSED');
  const canAssign = isAdmin && ['DRAFT', 'PENDING_APPROVAL', 'REJECTED'].includes(st);
  const canManageTeam =
    ev.myRole === 'OWNER' || ev.myRole === 'COORDINATOR' || isAdmin || runsEvent;
  const approvals = ev.approvals ?? [];
  const latest = approvals.length > 0 ? approvals[approvals.length - 1] : null;

  function submitForApproval() {
    run({ method: 'post', url: `/events/${id}/submit`, ok: 'Submitted for approval.' });
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <Link to={`/events/${ev.id}`} className="text-blue-600 text-sm">← Event page</Link>
        {ev.isApprover && st === 'PENDING_APPROVAL' && (
          <Link to="/approvals" className="text-blue-600 text-sm font-medium">Go to approvals</Link>
        )}
      </div>

      <div className="flex items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold">Manage: {ev.title}</h1>
        <StatusBadge status={st} />
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        {canRun && (
          <Link to={`/events/${id}/attendance`} className="text-blue-600 font-medium">
            Registrations and attendance
          </Link>
        )}
        {canRun && (
          <Link to={`/events/${id}/certificates`} className="text-blue-600 font-medium">
            Certificates and feedback
          </Link>
        )}
        {(ev.myRole || runsEvent) && (
          <Link to={`/scan/${id}`} className="text-blue-600 font-medium">
            Scan students (volunteer)
          </Link>
        )}
      </div>
      {message && (
        <p className={`text-sm ${message.kind === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{message.text}</p>
      )}

      <div className="bg-white rounded-lg shadow p-6 space-y-4">
        <h2 className="font-semibold">Event details</h2>
        {editing ? (
          <EventForm
            initial={fromEvent(ev)}
            submitLabel={st === 'DRAFT' ? 'Save draft' : 'Save changes'}
            showApproval={canSubmit}
            busy={act.isPending}
            error={null}
            onCancel={() => setEditing(false)}
            onSubmit={(values, forApproval) =>
              run({
                method: 'patch',
                url: `/events/${id}`,
                data: toPayload(values, canAct),
                ok: st === 'REJECTED' ? 'Saved. The event is a draft again. Submit it when ready.' : 'Event saved.',
                after: () => {
                  setEditing(false);
                  if (forApproval) submitForApproval();
                },
              })
            }
          />
        ) : (
          <>
            <dl className="grid sm:grid-cols-2 gap-3 text-sm">
              <div><dt className="text-gray-500">Starts</dt><dd>{formatIst(ev.startsAt)}</dd></div>
              <div><dt className="text-gray-500">Ends</dt><dd>{formatIst(ev.endsAt)}</dd></div>
              <div><dt className="text-gray-500">Venue</dt><dd>{ev.venue}</dd></div>
              <div><dt className="text-gray-500">Register before</dt><dd>{formatIst(ev.registrationDeadline)}</dd></div>
              <div><dt className="text-gray-500">Seats</dt><dd>{ev.capacity === null ? 'No limit' : ev.capacity}</dd></div>
              <div><dt className="text-gray-500">Activity points</dt><dd>{ev.points}</dd></div>
            </dl>
            {canEdit ? (
              <button onClick={() => setEditing(true)} className="border rounded px-4 py-2 text-sm">Edit event</button>
            ) : (
              <p className="text-xs text-gray-500">Only draft or rejected events can be edited.</p>
            )}
          </>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 space-y-4">
        <h2 className="font-semibold">Approval</h2>

        <p className="text-sm text-gray-700">
          {latest === null
            ? 'No approver is assigned yet.'
            : latest.decision === 'PENDING'
              ? 'An approver is assigned. Waiting for a decision.'
              : latest.decision === 'APPROVED'
                ? 'Approved.'
                : 'Rejected. Edit the event and submit it again.'}
        </p>

        {canAssign && (
          <div className="flex gap-2">
            <input
              type="email"
              placeholder="Approver email (admin if faculty created the event)"
              value={approverEmail}
              onChange={(e) => setApproverEmail(e.target.value)}
              className="flex-1 border rounded px-3 py-2 text-sm"
            />
            <button
              disabled={act.isPending || approverEmail.trim() === ''}
              onClick={() =>
                run({
                  method: 'post',
                  url: `/events/${id}/approver`,
                  data: { approverEmail: approverEmail.trim().toLowerCase() },
                  ok: 'Approver assigned.',
                  after: () => setApproverEmail(''),
                })
              }
              className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
            >
              Assign approver
            </button>
          </div>
        )}
        {!canAssign && st === 'DRAFT' && latest === null && (
          <p className="text-xs text-gray-500">Ask an Admin to assign an approver.</p>
        )}

        <div className="flex flex-wrap gap-3">
          {canSubmit && !editing && (
            <button
              disabled={act.isPending}
              onClick={submitForApproval}
              className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
            >
              Submit for approval
            </button>
          )}
          {canComplete && (
            <button
              disabled={act.isPending}
              onClick={() => run({ method: 'post', url: `/events/${id}/complete`, ok: 'The event is completed.' })}
              className="bg-green-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
            >
              Mark as completed
            </button>
          )}
          {canCancel && (
            <button
              disabled={act.isPending}
              onClick={() => {
                if (window.confirm('Cancel this event? This cannot be undone.')) {
                  run({ method: 'post', url: `/events/${id}/cancel`, ok: 'The event was cancelled.' });
                }
              }}
              className="border border-red-600 text-red-600 rounded px-4 py-2 text-sm disabled:opacity-50"
            >
              Cancel event
            </button>
          )}
        </div>

        {approvals.length > 0 && (
          <div>
            <h3 className="text-sm font-medium mb-2">History</h3>
            <ul className="space-y-1 text-sm text-gray-700">
              {approvals.map((a) => (
                <li key={a.id}>
                  {a.decision === 'PENDING' ? 'Waiting' : a.decision === 'APPROVED' ? 'Approved' : 'Rejected'}{' '}
                  · {formatIst(a.decidedAt ?? a.createdAt)}
                  {a.remarks ? ` · "${a.remarks}"` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="bg-white rounded-lg shadow p-6 space-y-4">
        <h2 className="font-semibold">Team</h2>
        {teamQ.isLoading && <p className="text-sm text-gray-600">Loading team…</p>}
        {teamQ.isError && <p className="text-sm text-red-600">{errorMessage(teamQ.error)}</p>}

        <ul className="divide-y text-sm">
          {teamQ.data?.map((m) => (
            <li key={m.userId} className="py-2 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium">{m.name}</div>
                <div className="text-gray-500">{m.email} · {m.role.toLowerCase()}</div>
              </div>
              {canManageTeam && m.role !== 'OWNER' && (
                <div className="flex gap-2">
                  <button
                    disabled={act.isPending}
                    onClick={() =>
                      run({
                        method: 'patch',
                        url: `/events/${id}/team/${m.userId}`,
                        data: { role: m.role === 'COORDINATOR' ? 'VOLUNTEER' : 'COORDINATOR' },
                        ok: 'Role changed.',
                      })
                    }
                    className="border rounded px-3 py-1 text-xs disabled:opacity-50"
                  >
                    {m.role === 'COORDINATOR' ? 'Make volunteer' : 'Make coordinator'}
                  </button>
                  <button
                    disabled={act.isPending}
                    onClick={() =>
                      run({
                        method: 'delete',
                        url: `/events/${id}/team/${m.userId}`,
                        ok: 'Team member removed.',
                      })
                    }
                    className="border border-red-600 text-red-600 rounded px-3 py-1 text-xs disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>

        {canManageTeam && (
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              placeholder="Member email"
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              className="flex-1 min-w-48 border rounded px-3 py-2 text-sm"
            />
            <select
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value as 'COORDINATOR' | 'VOLUNTEER')}
              className="border rounded px-3 py-2 text-sm bg-white"
            >
              <option value="VOLUNTEER">Volunteer</option>
              <option value="COORDINATOR">Coordinator</option>
            </select>
            <button
              disabled={act.isPending || memberEmail.trim() === ''}
              onClick={() =>
                run({
                  method: 'post',
                  url: `/events/${id}/team`,
                  data: { email: memberEmail.trim().toLowerCase(), role: memberRole },
                  ok: 'Team member added.',
                  after: () => setMemberEmail(''),
                })
              }
              className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
            >
              Add
            </button>
          </div>
        )}
        <p className="text-xs text-gray-500">The team is locked after the event is completed.</p>
      </div>
    </div>
  );
}