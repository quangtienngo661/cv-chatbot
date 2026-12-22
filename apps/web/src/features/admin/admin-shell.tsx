'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Button } from '../../components/ui/button';
import { logout } from '../../lib/api/admin';

const PAGES = [
  ['/admin', 'Overview'],
  ['/admin/providers', 'Providers'],
  ['/admin/prompts', 'Prompts'],
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  // Signing out leaves the page whether or not the request arrived.
  const signOut = () => void logout().finally(() => router.replace('/admin/login'));

  return (
    <div className="app">
      <header>
        <div className="bar">
          <span className="brand">CV Feedback admin</span>
          <Button variant="bare" onClick={signOut}>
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
        <div className="admin">{children}</div>
      </main>
    </div>
  );
}
