import { chatHistory } from './history';
import type { Turn } from './session-reducer';

const turn = (n: number, o: Partial<Turn> = {}): Turn => ({
  id: String(n),
  question: `q${n}`,
  answer: `a${n}`,
  status: 'done',
  ...o,
});
const pairs = (turns: Turn[], maxPairs = 4) => chatHistory(turns, maxPairs);

describe('chatHistory', () => {
  it('sends the last turns that have an answer, as pairs', () => {
    const turns = [turn(1), turn(2), turn(3), turn(4, { answer: '', status: 'failed' }), turn(5)];
    expect(pairs(turns, 2)).toEqual([
      { role: 'user', content: 'q3' },
      { role: 'assistant', content: 'a3' },
      { role: 'user', content: 'q5' },
      { role: 'assistant', content: 'a5' },
    ]);
  });

  it.each([
    ['stopped', { status: 'stopped' as const }],
    ['interrupted', { status: 'interrupted' as const }],
    ['cut short', { truncated: true }],
  ])('marks a %s answer as incomplete', (_, o) => {
    expect(pairs([turn(1, o)])[1]).toEqual({ role: 'assistant', content: 'a1', incomplete: true });
  });

  it('leaves out a turn that is still being answered', () => {
    expect(pairs([turn(1, { status: 'streaming' })])).toEqual([]);
  });

  it('cuts a very long answer, keeping the end of an unfinished one and the start of another', () => {
    const long = `START${'x'.repeat(9000)}END`;
    const [, whole] = pairs([turn(1, { answer: long })]);
    expect([whole!.content.length, whole!.content.startsWith('START')]).toEqual([8000, true]);
    const [, cut] = pairs([turn(1, { answer: long, status: 'stopped' })]);
    expect([cut!.content.length, cut!.content.endsWith('END')]).toEqual([8000, true]);
  });
});
