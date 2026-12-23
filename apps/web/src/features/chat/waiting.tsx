import { Button } from '../../components/ui/button';

export function Waiting({ text, onCancel }: { text: string; onCancel?: () => void }) {
  return (
    <div className="wait" role="status">
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>{text}</span>
      {onCancel && (
        <Button variant="line" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </div>
  );
}
