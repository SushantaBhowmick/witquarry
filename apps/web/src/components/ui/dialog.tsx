'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  danger,
  keepOpen,
  loading,
  confirmDisabled,
  size = 'default',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /** Without a confirm action the dialog is informational and only offers the cancel button. */
  confirmLabel?: string;
  cancelLabel: string;
  onConfirm?: () => void;
  danger?: boolean;
  /** Leave closing to the caller, e.g. after an async action succeeds. */
  keepOpen?: boolean;
  loading?: boolean;
  confirmDisabled?: boolean;
  size?: 'default' | 'lg' | 'xl';
}) {
  const t = useTranslations('common');
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="animate-fade-in fixed inset-0 z-40 bg-[#0d2326]/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            'animate-dialog-in fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-lg',
            size === 'xl'
              ? 'w-[min(100%-2rem,60rem)]'
              : size === 'lg'
                ? 'w-[min(100%-2rem,36rem)]'
                : 'w-[min(100%-2rem,27rem)]',
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="font-serif text-xl leading-7 text-foreground">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1.5 text-sm text-muted">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-2 text-muted" aria-label={t('close')}>
                <X />
              </Button>
            </DialogPrimitive.Close>
          </div>
          {children}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {cancelLabel}
            </Button>
            {onConfirm && confirmLabel ? (
              <Button
                variant={danger ? 'danger' : 'primary'}
                loading={loading}
                disabled={confirmDisabled}
                onClick={() => {
                  onConfirm();
                  if (!keepOpen) {
                    onOpenChange(false);
                  }
                }}
              >
                {confirmLabel}
              </Button>
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
