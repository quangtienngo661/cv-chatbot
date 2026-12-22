import type { Env } from '../config/env.js';

export interface AdminAccount {
  email: string;
  passwordHash: string;
  sessionSecret: string;
}

/** The one admin, or null when any of the three variables is unset: then every admin route is closed. */
export function adminAccount(env: Env): AdminAccount | null {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD_HASH: passwordHash, SESSION_SECRET: sessionSecret } = env;
  return email && passwordHash && sessionSecret ? { email, passwordHash, sessionSecret } : null;
}
