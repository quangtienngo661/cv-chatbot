// Fails when README.md or CLAUDE.md promises something that is no longer true. Part of `pnpm test`.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TUNING } from '../apps/api/src/config/tuning.ts';

const DOCS = ['README.md', 'CLAUDE.md'];
const PNPM_BUILT_INS = new Set(['add', 'audit', 'dlx', 'exec', 'install']);
const FILE_NAME = /\.(css|Dockerfile|example|html|json|md|mjs|png|ts|tsx|yaml|yml)$/;

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (name) => (existsSync(root + name) ? readFileSync(root + name, 'utf8') : null);
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const ignored = (path) => spawnSync('git', ['check-ignore', '--quiet', path], { cwd: root }).status === 0;

const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(Boolean);
const names = new Set(files.map((file) => basename(file)));
const folders = new Set(files.filter((file) => file.includes('/')).map((file) => file.split('/')[0]));
const scripts = JSON.parse(read('package.json')).scripts;

const problems = [];
const checked = { commands: 0, paths: 0, variables: 0 };

for (const doc of DOCS) {
  const text = read(doc);
  if (text === null) {
    problems.push(`${doc} is missing`);
    continue;
  }
  const blocks = [...text.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((match) => match[1]);
  const spans = [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);

  for (const code of [...blocks, ...spans]) {
    for (const [, script] of code.matchAll(/\bpnpm (?:run )?([a-z][\w:-]*)/g)) {
      if (PNPM_BUILT_INS.has(script)) continue;
      checked.commands++;
      if (!scripts[script]) problems.push(`${doc}: \`pnpm ${script}\` is not a script in package.json`);
    }
  }

  for (const span of spans) {
    // Not a file of this repository: a command, a glob, a placeholder, an address or a package name.
    if (/[\s*<>{}$=(]/.test(span) || /^([~/@]|https?:)/.test(span)) continue;
    const path = span.replace(/:\d+$/, '');
    const isPath = FILE_NAME.test(path) || path.endsWith('/') || folders.has(path.split('/')[0]);
    if (!isPath || ignored(path)) continue;
    checked.paths++;
    const found = path.includes('/') ? existsSync(root + path) : existsSync(root + path) || names.has(path);
    if (!found) problems.push(`${doc}: \`${span}\` does not exist`);
  }
}

const example = Object.fromEntries(
  [...read('.env.example').matchAll(/^([A-Z][A-Z0-9_]*)=(.*)$/gm)].map(([, name, value]) => [name, value.trim()]),
);
const table = new Set([...(read('README.md') ?? '').matchAll(/^\| `([A-Z][A-Z0-9_]*)` +\|/gm)].map(([, name]) => name));
for (const name of Object.keys(example)) {
  checked.variables++;
  if (!table.has(name)) problems.push(`README.md: the variable table has no row for ${name}`);
}
for (const name of table) {
  if (!(name in example)) problems.push(`README.md: ${name} is in the variable table but not in .env.example`);
}

const defaults = {
  CV_MAX_TOKENS: TUNING.runtimeLimits.maxCvTokens,
  CHAT_HISTORY_PAIRS: TUNING.runtimeLimits.maxHistoryPairs,
};
for (const [id, limits] of Object.entries(TUNING.providerLimits)) {
  defaults[`${id.toUpperCase()}_MAX_OUTPUT_TOKENS`] = limits.maxOutputTokens;
  defaults[`${id.toUpperCase()}_MAX_INPUT_TOKENS`] = limits.maxInputTokens;
  defaults[`${id.toUpperCase()}_DAILY_REQUESTS`] = limits.dailyRequests ?? 'unlimited';
}
for (const [name, value] of Object.entries(defaults)) {
  if (example[name] !== String(value)) {
    problems.push(`.env.example: ${name} is "${example[name] ?? ''}" but the default in tuning.ts is ${value}`);
  }
}

const COLUMN_TYPES = { BigInt: 'bigint', Boolean: 'boolean', DateTime: 'timestamptz', Int: 'integer', String: 'text' };
const schema = read('apps/api/prisma/schema.prisma');
const mapped = (body, name) => body.match(/@@map\("(\w+)"\)/)?.[1] ?? name;
const enums = Object.fromEntries(
  [...schema.matchAll(/^enum (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, body]) => [name, mapped(body, name)]),
);
const inSchema = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].flatMap(([, model, body]) =>
  [...body.matchAll(/^ {2}(\w+) +(\w+)\??(.*)$/gm)].map(([, field, type, rest]) => {
    const column = rest.match(/(?<!@)@map\("(\w+)"\)/)?.[1] ?? field;
    const columnType = rest.includes('@db.Uuid') ? 'uuid' : (enums[type] ?? COLUMN_TYPES[type] ?? type);
    return `${mapped(body, model)}.${column} ${columnType}`;
  }),
);
const diagram = (read('README.md') ?? '').match(/^```mermaid\r?\nerDiagram\r?\n([\s\S]*?)^```/m)?.[1] ?? '';
const inDiagram = [...diagram.matchAll(/^ {2}(\w+) \{([\s\S]*?)^ {2}\}/gm)].flatMap(([, table, body]) =>
  [...body.matchAll(/^ {4}(\w+) (\w+)/gm)].map(([, type, column]) => `${table}.${column} ${type}`),
);
checked.columns = inSchema.length;
for (const column of inSchema) {
  if (!inDiagram.includes(column)) problems.push(`README.md: the database diagram has no ${column}`);
}
for (const column of inDiagram) {
  if (!inSchema.includes(column))
    problems.push(`README.md: ${column} is in the database diagram but not in schema.prisma`);
}

if (problems.length > 0) {
  console.error(`docs-check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `docs-check: ${checked.commands} commands, ${checked.paths} paths, ${checked.variables} variables and ${checked.columns} columns are correct`,
);
