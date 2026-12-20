import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';

type Tab = 'participating' | 'organizing';

export default function Dashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('participating');

  const tabClass = (t: Tab) =>
    `px-4 py-2 text-sm font-medium border-b-2 ${
      tab === t
        ? 'border-blue-600 text-blue-600'
        : 'border-transparent text-gray-600 hover:text-gray-900'
    }`;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Welcome, {user?.name}</h1>

      <div className="border-b flex gap-2" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'participating'}
          className={tabClass('participating')}
          onClick={() => setTab('participating')}
        >
          Participating
        </button>
        <button
          role="tab"
          aria-selected={tab === 'organizing'}
          className={tabClass('organizing')}
          onClick={() => setTab('organizing')}
        >
          Organizing
        </button>
      </div>

      {tab === 'participating' && (
        <div role="tabpanel" className="bg-white rounded-lg shadow p-6 text-gray-600">
          <p className="font-medium text-gray-800">No events yet</p>
          <p className="text-sm mt-1">
            Events you register for will show here, with your attendance and certificates.
          </p>
        </div>
      )}

      {tab === 'organizing' && (
        <div role="tabpanel" className="bg-white rounded-lg shadow p-6 text-gray-600">
          <p className="font-medium text-gray-800">No events yet</p>
          <p className="text-sm mt-1">
            Events you create or help organize will show here.
          </p>
        </div>
      )}
    </div>
  );
}