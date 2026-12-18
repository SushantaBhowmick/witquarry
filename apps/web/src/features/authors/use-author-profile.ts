'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import type { AuthorProfile } from '@/lib/api/types';

/** Loads the signed-in user's author profile; `null` means none exists. */
export function useAuthorProfile() {
  const [author, setAuthor] = useState<AuthorProfile | null | undefined>(undefined);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    setError(false);
    try {
      setAuthor(await apiRequest<AuthorProfile | null>('/authors/me'));
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    void reload();
  }, [reload]);

  return { author, setAuthor, error, reload };
}
