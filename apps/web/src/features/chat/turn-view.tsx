import { Button } from '../../components/ui/button';
import { Markdown } from '../../components/ui/markdown';
import type { Turn } from '../session/session-reducer';
import { ErrorNotice, type Recovery } from './error-actions';
import { Waiting } from './waiting';

const CONTINUE = 'Continue from where you stopped.';

/** A question and its answer. Only the last turn gets actions, so the order of the conversation never changes. */
export function TurnView(props: { turn: Turn; recovery?: Recovery; onAsk?: (question: string) => void }) {
  const { turn, recovery, onAsk } = props;
  return (
    <>
      <div className="mine">{turn.question}</div>
      <div className="bot">
        {turn.answer && <Markdown text={turn.answer} />}
        {turn.status === 'waiting' && <Waiting text="Writing a reply" />}
        {turn.status === 'stopped' && <p className="tag">Stopped</p>}
        {turn.error && (
          <ErrorNotice
            error={turn.error}
            prefix={turn.status === 'interrupted' ? 'Interrupted. ' : undefined}
            recovery={recovery}
          />
        )}
        {turn.truncated && (
          <div className="tag">
            <span>The answer was cut short.</span>
            {onAsk && (
              <Button variant="line" onClick={() => onAsk(CONTINUE)}>
                Continue
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
