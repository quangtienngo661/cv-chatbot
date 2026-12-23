'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/button';
import { logout } from '../../lib/api/admin';
import { ApiClientError } from '../../lib/api/errors';

const PAGES = [
  ['/admin', 'Overview'],
  ['/admin/providers', 'Providers'],
  ['/admin/prompts', 'Prompts'],
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  // Only the API can end the session, so the page stays until it has.
  async function signOut() {
    setFailed(false);
    try {
      await logout();
    } catch (error) {
      const alreadyEnded = error instanceof ApiClientError && error.body.code === 'UNAUTHORIZED';
      if (!alreadyEnded) return setFailed(true);
    }
    router.replace('/admin/login');
  }

  return (
    <div className="app">
      <header>
        <div className="bar">
          <span className="brand">CV Feedback admin</span>
          <Button variant="bare" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
        <nav className="bar nav" aria-label="Admin">
          {PAGES.map(([href, label]) => (
            <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="page">
        <div className="admin">
          {failed && (
            <p className="alert" role="alert">
              Couldn&apos;t sign out. You are still signed in. Try again.
            </p>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
