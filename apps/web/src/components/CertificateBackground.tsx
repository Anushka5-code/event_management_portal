import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';
import { toJpeg } from './PosterInput';
import { useState } from 'react';

export default function CertificateBackground({ eventId }: { eventId: string }) {
  const client = useQueryClient();
  const key = ['certificate-background', eventId];
  const [error, setError] = useState('');
  const q = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await api.get<{ image: string | null }>(`/events/${eventId}/certificate-background`)).data,
  });

  async function save(file: File | null) {
    setError('');
    try {
      const image = file ? await toJpeg(file, 1600) : null;
      await api.put(`/events/${eventId}/certificate-background`, { image });
      await client.invalidateQueries({ queryKey: key });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="bg-white rounded-lg shadow p-6 space-y-2 text-sm">
      <h2 className="font-semibold">Certificate design</h2>
      <p className="text-gray-600">
        Landscape A4 image. Keep the middle and the bottom-right corner empty for the details and QR code.
      </p>
      <input
        type="file"
        accept="image/jpeg,image/png"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void save(file);
        }}
      />
      {q.data?.image && (
        <>
          <img src={q.data.image} alt="Certificate background" className="max-h-48 rounded border" />
          <button onClick={() => void save(null)} className="text-red-600">
            Use the standard design
          </button>
        </>
      )}
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}