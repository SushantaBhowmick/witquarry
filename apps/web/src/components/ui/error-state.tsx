'use client';

import { ShieldAlert } from 'lucide-react';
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
    <div className="rounded-lg border border-border bg-surface px-6 py-10 text-center shadow-xs">
      <span
        aria-hidden
        className="mx-auto mb-4 grid size-11 place-items-center rounded-full bg-error-soft text-error"
      >
        <ShieldAlert className="size-5" />
      </span>
      <p className="mx-auto max-w-md text-foreground" role="alert">
        {message}
      </p>
      {onRetry ? (
        <Button className="mt-5" variant="secondary" onClick={onRetry}>
          {t('retry')}
        </Button>
      ) : null}
    </div>
  );
}
