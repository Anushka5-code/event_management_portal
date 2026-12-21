import axios from 'axios';
import { api } from './api';

export class DownloadError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

// Downloads a certificate PDF. The request carries the login token, so a plain link would not work.
export async function downloadPdf(certId: string, fileName: string): Promise<void> {
  try {
    const res = await api.get<Blob>(`/certificates/${certId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
      try {
        const body = JSON.parse(await err.response.data.text()) as { error?: string; code?: string };
        throw new DownloadError(body.error ?? 'Could not download the certificate.', body.code);
      } catch (inner) {
        if (inner instanceof DownloadError) throw inner;
      }
    }
    throw new DownloadError('Could not download the certificate. Please try again.');
  }
}