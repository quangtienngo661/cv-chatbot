import type { ApiErrorDetail } from '../../lib/api/errors';
import { waitWords } from '../../lib/wait-words';

export function Failure({ error }: { error: ApiErrorDetail | null }) {
  if (!error) return null;
  return (
    <div className="alert" role="alert">
      <span>
        {error.message}
        {error.retryAfterSeconds ? ` Try again in ${waitWords(error.retryAfterSeconds)}.` : ''}
      </span>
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
