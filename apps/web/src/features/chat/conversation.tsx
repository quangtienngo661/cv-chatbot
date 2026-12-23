'use client';

import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icons';
import { ReviewView } from '../review/review-view';
import { isAnswering, type SessionState } from '../session/session-reducer';
import { Composer } from './composer';
import { ErrorNotice, type Recovery } from './error-actions';
import { TurnView } from './turn-view';
import { useAutoScroll } from './use-auto-scroll';
import { Waiting } from './waiting';

export function Conversation(props: {
  state: Extract<SessionState, { phase: 'talk' }>;
  onAsk: (question: string) => void;
  onStop: () => void;
  onCancel: () => void;
  recoverReview: Recovery;
  recoverTurn: Recovery;
  onOpenNotice: () => void;
}) {
  const { file, review, reviewError, turns } = props.state;
  const { ref, paused, onScroll, jump } = useAutoScroll(turns);
  const last = turns.at(-1);
  const answering = last !== undefined && isAnswering(last);

  const ask = (question: string) => {
    // Sending a question means wanting to see it, wherever the reader had scrolled to.
    jump();
    props.onAsk(question);
  };

  return (
    <main className="talkwrap">
      <div className="talk">
        <div className="scroll" ref={ref} onScroll={onScroll} tabIndex={0} role="region" aria-label="Conversation">
          <div className="col">
            <div className="log">
              <div className="mine">
                {file.name}, {file.pages} {file.pages === 1 ? 'page' : 'pages'}
              </div>
              {!review && !reviewError && <Waiting text="Reviewing your CV" onCancel={props.onCancel} />}
              {reviewError && (
                <div className="bot">
                  <ErrorNotice error={reviewError} recovery={props.recoverReview} />
                </div>
              )}
              {review && <ReviewView review={review} />}
              {review && turns.length === 0 && (
                <div className="ask noprint">
                  <h3>Ask a follow-up</h3>
                  <div className="row">
                    {review.suggestedQuestions.map((question, i) => (
                      <button key={i} type="button" className="chip" onClick={() => ask(question)}>
                        {question}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {turns.map((turn) => (
                <TurnView
                  key={turn.id}
                  turn={turn}
                  recovery={turn === last ? props.recoverTurn : undefined}
                  onAsk={turn === last && !turn.error ? ask : undefined}
                />
              ))}
            </div>
          </div>
        </div>
        {paused && (
          <Button className="jump rounded-[22px]" onClick={jump}>
            <Icon name="down" />
            New messages
          </Button>
        )}
      </div>
      {/* Said once, when a reply is complete; the reply itself is not read out as it streams. */}
      <p className="sr-only" aria-live="polite">
        {last?.status === 'done' ? 'Reply complete' : ''}
      </p>
      <Composer
        locked={!review}
        answering={answering}
        onSend={ask}
        onStop={props.onStop}
        onOpenNotice={props.onOpenNotice}
      />
    </main>
  );
}
