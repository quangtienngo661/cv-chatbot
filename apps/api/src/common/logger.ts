/**
 * The one place that writes application logs: one JSON line per event.
 * Pass fixed text, names, numbers and ids only — never CV text, questions, answers or provider error bodies.
 */
export type LogFields = Record<string, string | number | boolean | null>;

const write = (level: 'info' | 'warn' | 'error', event: string, fields: LogFields) => {
  const line = `${JSON.stringify({ level, event, ...fields })}\n`;
  (level === 'error' ? process.stderr : process.stdout).write(line);
};

export const log = {
  info: (event: string, fields: LogFields = {}) => write('info', event, fields),
  warn: (event: string, fields: LogFields = {}) => write('warn', event, fields),
  error: (event: string, fields: LogFields = {}) => write('error', event, fields),
};
