import type { EventStatus } from '../lib/utils';

const STYLES: Record<EventStatus, { label: string; cls: string }> = {
  DRAFT: { label: 'Draft', cls: 'bg-gray-100 text-gray-700' },
  PENDING_APPROVAL: { label: 'Waiting for approval', cls: 'bg-yellow-100 text-yellow-800' },
  REJECTED: { label: 'Rejected', cls: 'bg-red-100 text-red-700' },
  PUBLISHED: { label: 'Open', cls: 'bg-green-100 text-green-700' },
  REGISTRATION_CLOSED: { label: 'Registration closed', cls: 'bg-orange-100 text-orange-700' },
  COMPLETED: { label: 'Completed', cls: 'bg-blue-100 text-blue-700' },
  CERTIFICATES_ISSUED: { label: 'Certificates issued', cls: 'bg-purple-100 text-purple-700' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-red-100 text-red-700' },
};

export default function StatusBadge({ status }: { status: EventStatus }) {
  const s = STYLES[status];
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>
      {s.label}
    </span>
  );
}