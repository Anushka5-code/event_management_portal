import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';
import QrImage from './QrImage';

interface Props {
  endpoint: string;
  method: 'get' | 'post';
  linkPath: (token: string) => string;
  help: string;
}

// Shows a QR code that gets a fresh token every 20 seconds (a token lives 30 to 60 seconds).
export default function RotatingCode({ endpoint, method, linkPath, help }: Props) {
  const q = useQuery({
    queryKey: ['rotating-code', method, endpoint],
    queryFn: async () =>
      (await api.request<{ token: string; expiresInSeconds: number }>({ method, url: endpoint }))
        .data,
    refetchInterval: 20000,
    refetchIntervalInBackground: true,
    retry: false,
    gcTime: 0,
  });

  if (q.isLoading) return <p className="text-sm text-gray-600">Making the code…</p>;
  if (q.isError) return <p className="text-sm text-red-600">{errorMessage(q.error)}</p>;
  if (!q.data) return null;

  const link = `${window.location.origin}${linkPath(q.data.token)}`;
  return (
    <div className="space-y-2">
      <QrImage value={link} />
      <p className="text-xs text-gray-500">{help}</p>
      <p className="text-xs break-all text-gray-600">{link}</p>
    </div>
  );
}