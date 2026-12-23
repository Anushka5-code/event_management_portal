import { useState } from 'react';
import { formatIst } from '../lib/utils';
import { istInputToIso } from '../lib/eventForm';

interface Props {
  id: string;
  label: string;
  value: string; // "YYYY-MM-DDTHH:mm" in IST, or "" when not complete
  onChange: (value: string) => void;
}

interface Parts {
  date: string;
  hour: string; // "1" to "12"
  minute: string; // "0" to "59"
  ampm: '' | 'AM' | 'PM';
}

const pad = (n: number) => String(n).padStart(2, '0');

function split(value: string): Parts {
  if (value.length < 16) return { date: '', hour: '', minute: '', ampm: '' };
  const h24 = Number(value.slice(11, 13));
  const m = Number(value.slice(14, 16));
  return {
    date: value.slice(0, 10),
    hour: String(h24 % 12 || 12),
    minute: String(m),
    ampm: h24 >= 12 ? 'PM' : 'AM',
  };
}

const sel = 'border rounded px-2 py-2 text-sm bg-white';

export default function DateTimeField({ id, label, value, onChange }: Props) {
  const [parts, setParts] = useState<Parts>(() => split(value));

  function update(patch: Partial<Parts>) {
    const next = { ...parts, ...patch };
    setParts(next);

    if (next.date && next.hour && next.minute !== '' && next.ampm) {
      const h12 = Number(next.hour);
      const h24 = next.ampm === 'PM' ? (h12 % 12) + 12 : h12 % 12;
      onChange(`${next.date}T${pad(h24)}:${pad(Number(next.minute))}`);
    } else {
      onChange('');
    }
  }

  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  if (parts.minute !== '' && !minutes.includes(Number(parts.minute))) {
    minutes.push(Number(parts.minute));
    minutes.sort((a, b) => a - b);
  }

  return (
    <div>
      <label className="block text-sm mb-1" htmlFor={`${id}-date`}>
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`${id}-date`}
          type="date"
          required
          value={parts.date}
          onChange={(e) => update({ date: e.target.value })}
          className={sel}
        />
        <select
          aria-label={`${label} hour`}
          required
          value={parts.hour}
          onChange={(e) => update({ hour: e.target.value })}
          className={sel}
        >
          <option value="">Hour</option>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
            <option key={h} value={String(h)}>
              {h}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} minutes`}
          required
          value={parts.minute}
          onChange={(e) => update({ minute: e.target.value })}
          className={sel}
        >
          <option value="">Min</option>
          {minutes.map((m) => (
            <option key={m} value={String(m)}>
              {pad(m)}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} AM or PM`}
          required
          value={parts.ampm}
          onChange={(e) => update({ ampm: e.target.value as Parts['ampm'] })}
          className={sel}
        >
          <option value="">AM/PM</option>
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
      </div>
      <p className="text-xs mt-1 text-gray-600">
        {value ? `Will be saved as: ${formatIst(istInputToIso(value))}` : 'Choose the date, hour, minutes and AM or PM.'}
      </p>
    </div>
  );
}