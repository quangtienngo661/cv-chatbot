'use client';

import type { PublicConfig } from '@cvf/shared';
import { useCallback, useEffect, useState } from 'react';
import { getPublicConfig } from '../../lib/api/client';

/** Which services receive the CV, and the limits. `failed` also when there is no service to offer. */
export function usePublicConfig() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const loaded = await getPublicConfig();
      setConfig(loaded);
      setFailed(loaded.providers.length === 0);
      return loaded;
    } catch {
      setFailed(true);
      return null;
    }
  }, []);

  useEffect(() => void load(), [load]);

  return { config, failed, reload: load };
}
