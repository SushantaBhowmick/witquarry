'use client';

import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { isApiError } from '@/lib/api/errors';

export function useApiErrorMessage() {
  const t = useTranslations('errors');

  return useCallback(
    (error: unknown): string => {
      if (!isApiError(error)) {
        return t('GENERIC');
      }
      try {
        return t(error.code as Parameters<typeof t>[0]);
      } catch {
        return error.message || t('GENERIC');
      }
    },
    [t],
  );
}
