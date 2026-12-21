'use client';

import { useEffect } from 'react';
import { sendSearchDemand } from '@/features/analytics/consent';
import { consumeSearchIntent } from './search-state';

export function SearchDemandTracker({
  query,
  page,
  receipt,
  hasError,
}: {
  query: string;
  page: number;
  receipt: string | null;
  hasError: boolean;
}) {
  useEffect(() => {
    if (hasError || page !== 1 || !query || !receipt) return;
    if (!consumeSearchIntent(query)) return;
    void sendSearchDemand(receipt);
  }, [hasError, page, query, receipt]);

  return null;
}
