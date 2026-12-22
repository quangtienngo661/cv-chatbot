'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { ApiClientError, detail, type ApiErrorDetail } from '../../lib/api/errors';

/** What to do when an admin request fails: an ended session goes back to sign in, the rest is shown. */
export function useAdminError(show: (error: ApiErrorDetail) => void) {
  const router = useRouter();
  return useCallback(
    (error: unknown) => {
      const body = error instanceof ApiClientError ? error.body : detail('INTERNAL_ERROR');
      if (body.code === 'UNAUTHORIZED') router.replace('/admin/login');
      else show(body);
    },
    [router, show],
  );
}
