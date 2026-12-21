import { useState, type ChangeEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { errorMessage } from '../lib/utils';

interface Preview {
  totalRows: number;
  validCount: number;
  newCount: number;
  alreadyPresentCount: number;
  errorCount: number;
  valid: { row: number; name: string; email: string; alreadyPresent: boolean }[];
  errors: { row: number; message: string }[];
}

interface Saved {
  imported: number;
  alreadyPresent: number;
  rejected: number;
}

export default function CsvImport({ eventId }: { eventId: string }) {
  const qc = useQueryClient();
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);

  const check = useMutation({
    mutationFn: async () =>
      (await api.post<Preview>(`/events/${eventId}/attendance/import`, { csv })).data,
    onSuccess: (data) => {
      setPreview(data);
      setSaved(null);
      setError(null);
    },
    onError: (err) => {
      setPreview(null);
      setError(errorMessage(err));
    },
  });

  const save = useMutation({
    mutationFn: async () =>
      (await api.post<Saved>(`/events/${eventId}/attendance/confirm`, { csv })).data,
    onSuccess: (data) => {
      setSaved(data);
      setPreview(null);
      setError(null);
      qc.invalidateQueries({ queryKey: ['attendance', eventId] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsv(await file.text());
    setPreview(null);
    setSaved(null);
    setError(null);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">
        Upload a CSV file with an <strong>email</strong> or <strong>rollNo</strong> column. The file
        is checked first. Nothing is saved until you confirm.
      </p>

      <input type="file" accept=".csv,text/csv" onChange={onFile} className="text-sm" />

      <textarea
        rows={5}
        placeholder={'Or paste the CSV here, for example:\nemail\nstudent@college.edu'}
        value={csv}
        onChange={(e) => {
          setCsv(e.target.value);
          setPreview(null);
          setSaved(null);
        }}
        className="w-full border rounded px-3 py-2 text-sm font-mono"
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        disabled={csv.trim() === '' || check.isPending}
        onClick={() => check.mutate()}
        className="border border-blue-600 text-blue-600 rounded px-4 py-2 text-sm disabled:opacity-50"
      >
        {check.isPending ? 'Checking…' : 'Check file'}
      </button>

      {preview && (
        <div className="border rounded p-4 space-y-3 text-sm">
          <p>
            <strong>{preview.totalRows}</strong> rows checked: <strong>{preview.validCount}</strong>{' '}
            valid ({preview.newCount} new, {preview.alreadyPresentCount} already present),{' '}
            <strong>{preview.errorCount}</strong> rejected.
          </p>

          {preview.errors.length > 0 && (
            <div>
              <p className="font-medium text-red-700">Rejected rows</p>
              <ul className="list-disc pl-5 text-red-700">
                {preview.errors.map((e) => (
                  <li key={`${e.row}-${e.message}`}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview.valid.length > 0 && (
            <div>
              <p className="font-medium text-green-700">Valid rows</p>
              <ul className="list-disc pl-5">
                {preview.valid.map((v) => (
                  <li key={v.row}>
                    Row {v.row}: {v.name} ({v.email}){v.alreadyPresent ? ' · already present' : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            disabled={preview.validCount === 0 || save.isPending}
            onClick={() => save.mutate()}
            className="bg-blue-600 text-white rounded px-4 py-2 text-sm disabled:opacity-50"
          >
            {save.isPending ? 'Saving…' : `Save ${preview.validCount} valid rows`}
          </button>
        </div>
      )}

      {saved && (
        <p className="text-sm text-green-700">
          Saved. {saved.imported} marked present, {saved.alreadyPresent} were already present,{' '}
          {saved.rejected} rejected.
        </p>
      )}
    </div>
  );
}