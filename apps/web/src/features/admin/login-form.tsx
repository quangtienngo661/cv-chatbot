'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { login } from '../../lib/api/admin';
import { ApiClientError, detail, type ApiErrorDetail } from '../../lib/api/errors';
import { Failure } from './failure';

export function LoginForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorDetail | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await login({ email: fields.get('email') as string, password: fields.get('password') as string });
      router.replace('/admin');
    } catch (failure) {
      setError(failure instanceof ApiClientError ? failure.body : detail('INTERNAL_ERROR'));
      setBusy(false);
    }
  }

  return (
    <form className="signin" onSubmit={submit}>
      <h1 className="title">Sign in</h1>
      <label>
        Email
        <input type="email" name="email" autoComplete="username" required />
      </label>
      <label>
        Password
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      <Failure error={error} />
      <Button type="submit" disabled={busy}>
        Sign in
      </Button>
    </form>
  );
}
