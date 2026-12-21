import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';
import { toPayload, type EventFormValues } from '../lib/eventForm';
import EventForm from '../components/EventForm';

export default function CreateEvent() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const create = useMutation({
    mutationFn: async (v: EventFormValues) =>
      (await api.post<{ id: string }>('/events', toPayload(v, true))).data,
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['organizing'] });
      navigate(`/events/${data.id}/manage`);
    },
  });

  return (
    <div className="max-w-2xl space-y-6">
      <Link to="/events" className="text-blue-600 text-sm">
        ← Back to events
      </Link>
      <h1 className="text-2xl font-semibold">Create event</h1>
      <p className="text-sm text-gray-600">
        The event starts as a draft. An Admin assigns a faculty approver, then you submit it for
        approval.
      </p>
      <div className="bg-white rounded-lg shadow p-6">
        <EventForm
          submitLabel="Create draft"
          busy={create.isPending}
          error={create.isError ? errorMessage(create.error) : null}
          onSubmit={(v) => create.mutate(v)}
        />
      </div>
    </div>
  );
}