import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { errorMessage } from '../lib/utils';

interface Props {
  eventId: string;
  min: number;
  max: number;
}

interface MyTeamRow {
  eventId: string;
  name: string;
  myStatus: string;
}

const field = 'w-full border rounded px-3 py-2 text-sm';

export default function TeamForm({ eventId, min, max }: Props) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [emails, setEmails] = useState<string[]>(Array(min - 1).fill(''));

  const teams = useQuery({
    queryKey: ['my-teams', user?.id],
    queryFn: async () => (await api.get<MyTeamRow[]>('/team-registrations/mine')).data,
  });

  const create = useMutation({
    mutationFn: async () =>
      (await api.post(`/team-registrations/events/${eventId}`, { name, emails })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-teams'] }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  const mine = teams.data?.find((t) => t.eventId === eventId && t.myStatus !== 'DECLINED');
  if (mine) {
    return (
      <p className="text-sm text-gray-700">
        You are in team <strong>{mine.name}</strong>. It is registered only after every member
        approves.{' '}
        <Link to="/my-team" className="text-blue-600 font-medium">
          Open My Team
        </Link>
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm text-gray-600">
        Team of {min} to {max} people, including you. You will be the team leader.
      </p>
      <p className="text-sm">
        Leader: <strong>{user?.name}</strong>
      </p>
      <input
        required
        minLength={2}
        maxLength={50}
        placeholder="Team name"
        className={field}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {emails.map((email, i) => (
        <div key={i} className="flex gap-2">
          <input
            type="email"
            required
            placeholder={`Member ${i + 1} email`}
            className={field}
            value={email}
            onChange={(e) => setEmails(emails.map((x, j) => (j === i ? e.target.value : x)))}
          />
          {emails.length > min - 1 && (
            <button
              type="button"
              className="text-sm text-red-600"
              onClick={() => setEmails(emails.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      {emails.length < max - 1 && (
        <button
          type="button"
          className="text-sm text-blue-600"
          onClick={() => setEmails([...emails, ''])}
        >
          + Add member
        </button>
      )}
      {create.isError && <p className="text-sm text-red-600">{errorMessage(create.error)}</p>}
      <div>
        <button
          type="submit"
          disabled={create.isPending}
          className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
        >
          {create.isPending ? 'Sending…' : 'Send invites'}
        </button>
      </div>
    </form>
  );
}