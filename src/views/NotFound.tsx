import { Link } from 'react-router-dom';
import { useTitle } from '../lib/useTitle';

export function NotFound({ what = 'page' }: { what?: string }) {
  useTitle('Not found');
  return (
    <div className="page not-found">
      <h1>Off the map</h1>
      <p>There is no {what} at this address. It may have been a link from an older version of the survey.</p>
      <p>
        <Link to="/" className="btn btn-quiet">
          Back to the survey
        </Link>
      </p>
    </div>
  );
}
