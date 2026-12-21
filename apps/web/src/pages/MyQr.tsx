import { Link, useParams } from 'react-router-dom';
import RotatingCode from '../components/RotatingCode';

export default function MyQr() {
  const { id = '' } = useParams();
  return (
    <div className="max-w-md space-y-4">
      <Link to={`/events/${id}`} className="text-blue-600 text-sm">
        ← Event page
      </Link>
      <h1 className="text-2xl font-semibold">My check-in code</h1>
      <p className="text-sm text-gray-600">
        Show this code to a volunteer. It changes every 20 seconds, so a screenshot will not work.
      </p>
      <div className="bg-white rounded-lg shadow p-4">
        <RotatingCode
          endpoint={`/events/${id}/my-qr`}
          method="get"
          linkPath={(t) => `/scan/${id}?t=${encodeURIComponent(t)}`}
          help="The volunteer scans this code."
        />
      </div>
    </div>
  );
}