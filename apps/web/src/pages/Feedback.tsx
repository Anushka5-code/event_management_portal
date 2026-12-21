import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';

export default function Feedback() {
  const { id = '' } = useParams();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/events/${id}/feedback`, {
          rating,
          comment: comment.trim() || undefined,
        })
      ).data,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (rating < 1) {
      setLocalError('Please choose a rating from 1 to 5.');
      return;
    }
    send.mutate();
  }

  if (send.isSuccess) {
    return (
      <div className="max-w-md space-y-4">
        <h1 className="text-2xl font-semibold">Thank you!</h1>
        <p className="text-sm text-gray-700">Your feedback was saved.</p>
        <Link to="/certificates" className="inline-block bg-blue-600 text-white rounded px-4 py-2 text-sm">
          Go to my certificates
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-md space-y-4">
      <Link to={`/events/${id}`} className="text-blue-600 text-sm">
        ← Event page
      </Link>
      <h1 className="text-2xl font-semibold">Give feedback</h1>
      <p className="text-sm text-gray-600">
        Only students who attended the event can give feedback, after it is completed.
      </p>

      <form onSubmit={submit} className="bg-white rounded-lg shadow p-6 space-y-4">
        {(localError || send.isError) && (
          <p className="text-sm text-red-600">{localError ?? errorMessage(send.error)}</p>
        )}

        <div>
          <p className="text-sm mb-2">Rating</p>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                aria-pressed={rating === n}
                className={`w-10 h-10 rounded border text-sm ${
                  rating === n ? 'bg-blue-600 text-white border-blue-600' : 'bg-white'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500 mt-1">1 is poor, 5 is excellent.</p>
        </div>

        <div>
          <label className="block text-sm mb-1" htmlFor="comment">
            Comment (optional)
          </label>
          <textarea
            id="comment"
            rows={4}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="w-full border rounded px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={send.isPending}
          className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
        >
          {send.isPending ? 'Sending…' : 'Send feedback'}
        </button>
      </form>
    </div>
  );
}