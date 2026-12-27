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
    mutationFn: async ({ v, forApproval }: { v: EventFormValues; forApproval: boolean }) => {
      const { data } = await api.post<{ id: string }>('/events', toPayload(v, true));
      if (forApproval) {
        // If this fails, the event stays saved as a draft and can be submitted from Manage.
        await api.post(`/events/${data.id}/submit`).catch(() => undefined);
      }
      return data;
    },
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
        Save a draft to finish later, or submit it for approval. An Admin assigns the approver.
      </p>
      <div className="bg-white rounded-lg shadow p-6">
        <EventForm
          submitLabel="Save draft"
          showApproval
          busy={create.isPending}
          error={create.isError ? errorMessage(create.error) : null}
          onSubmit={(v, forApproval) => create.mutate({ v, forApproval })}
        />
      </div>
    </div>
  );
}