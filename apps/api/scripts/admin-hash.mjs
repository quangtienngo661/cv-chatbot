// `pnpm admin:hash`: asks for the admin password and prints the line for the server's env file.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import argon2 from 'argon2';

const MIN_CHARS = 12;

// What is typed goes nowhere, so the password is not shown.
const nowhere = new Writable({ write: (_chunk, _encoding, done) => done() });
const terminal = Boolean(process.stdin.isTTY);
if (terminal) process.stderr.write('Password: ');
const reader = createInterface({ input: process.stdin, output: nowhere, terminal });
const password = await new Promise((resolve) => {
  reader.once('line', resolve);
  reader.once('close', () => resolve(''));
});
reader.close();
if (terminal) process.stderr.write('\n');

if (password.length < MIN_CHARS) {
  console.error(`Use at least ${MIN_CHARS} characters.`);
  process.exit(1);
}
// The single quotes matter: without them Docker Compose replaces every $ in the hash, and sign-in always fails.
console.log(`ADMIN_PASSWORD_HASH='${await argon2.hash(password)}'`);
