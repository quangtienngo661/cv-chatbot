import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';

const script = fileURLToPath(new URL('../scripts/admin-hash.mjs', import.meta.url));

describe('pnpm admin:hash', () => {
  it('prints the line for the env file, with the hash in single quotes', async () => {
    const output = execFileSync(process.execPath, [script], { input: 'a long password\n', encoding: 'utf8' });
    const hash = /^ADMIN_PASSWORD_HASH='(\$argon2id\$[^']+)'$/m.exec(output)?.[1];
    expect(await argon2.verify(hash!, 'a long password')).toBe(true);
    expect(output).not.toContain('a long password');
  });

  it('refuses a short password', () => {
    expect(() => execFileSync(process.execPath, [script], { input: 'short\n', stdio: 'pipe' })).toThrow(
      /at least 12 characters/,
    );
  });
});
