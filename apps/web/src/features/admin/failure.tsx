import type { ApiErrorDetail } from '../../lib/api/errors';

export function Failure({ error }: { error: ApiErrorDetail | null }) {
  if (!error) return null;
  return (
    <div className="alert" role="alert">
      <span>{error.message}</span>
      {error.details && (
        <ul>
          {error.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
