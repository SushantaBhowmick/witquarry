'use client';

import { useTranslations } from 'next-intl';
import { Button } from './button';

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const t = useTranslations('common');
  return (
    <div className="rounded-[12px] border border-border bg-surface px-6 py-8 text-center">
      <p className="text-error" role="alert">
        {message}
      </p>
      {onRetry ? (
        <Button className="mt-4" variant="secondary" onClick={onRetry}>
          {t('retry')}
        </Button>
      ) : null}
    </div>
  );
}
