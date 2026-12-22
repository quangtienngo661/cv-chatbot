'use client';

import { LIMITS } from '@cvf/shared';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icons';

const COUNT_FROM = 900;
const MAX_HEIGHT = 160;

export function Composer(props: {
  /** There is no review to ask about yet. */
  locked: boolean;
  answering: boolean;
  onSend: (question: string) => void;
  onStop: () => void;
  onOpenNotice: () => void;
}) {
  const { locked, answering } = props;
  const [text, setText] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const wasAnswering = useRef(false);
  const sendable = !locked && !answering && text.trim() !== '' && text.length <= LIMITS.maxQuestionChars;

  // Ready for the next question once the reply ends.
  useEffect(() => {
    if (wasAnswering.current && !answering) area.current?.focus({ preventScroll: true });
    wasAnswering.current = answering;
  }, [answering]);

  const change = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const box = e.target;
    setText(box.value);
    box.style.height = '';
    // Two pixels for the border.
    box.style.height = `${Math.min(box.scrollHeight + 2, MAX_HEIGHT)}px`;
  };

  const send = () => {
    if (!sendable) return;
    props.onSend(text.trim());
    setText('');
    area.current!.style.height = '';
  };

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="col">
        <div className="field">
          <label className="sr-only" htmlFor="question">
            Your question
          </label>
          <textarea
            id="question"
            ref={area}
            rows={1}
            placeholder="Ask about your CV"
            value={text}
            disabled={locked || answering}
            onChange={change}
            onKeyDown={(e) => {
              // While an input method is composing, Enter picks a word; it must not send. Safari says so only
              // through the old key code 229.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              send();
            }}
          />
          {answering ? (
            <Button className="icon" aria-label="Stop" onClick={props.onStop}>
              <Icon name="stop" />
            </Button>
          ) : (
            <Button
              className="icon"
              type="submit"
              aria-label="Send"
              disabled={locked || text.length > LIMITS.maxQuestionChars}
            >
              <Icon name="send" />
            </Button>
          )}
        </div>
        {text.length >= COUNT_FROM && (
          <p className="count">
            {text.length} / {LIMITS.maxQuestionChars}
          </p>
        )}
        <div className="hint">
          <span>Enter to send, Shift+Enter for a new line</span>
          <button type="button" className="link" onClick={props.onOpenNotice}>
            What happens to your CV
          </button>
        </div>
      </div>
    </form>
  );
}
