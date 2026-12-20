'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { withReturnTo } from '@/lib/auth/return-to';
import { Dialog } from '@/components/ui/dialog';
import { useViewer } from '@/features/public/viewer';

/**
 * Who is using the controls. `ready` stays false until the session is known, so controls keep
 * their size and simply wait instead of flashing a guest state for a signed-in reader.
 */
export function useEngagementViewer(): { ready: boolean; userId: string | null | undefined } {
  const viewer = useViewer();
  if (!viewer || viewer.status === 'loading') return { ready: false, userId: undefined };
  return { ready: true, userId: viewer.status === 'authenticated' ? (viewer.user?.id ?? null) : null };
}

export type PromptReason = 'react' | 'save' | 'follow';

/**
 * Invites a guest to sign in, returning to this page afterwards. Signing in never performs the
 * action on its own; the reader sees their existing state and chooses again.
 */
export function useSignInPrompt() {
  const [reason, setReason] = useState<PromptReason | null>(null);
  const t = useTranslations('engagement');
  const router = useRouter();
  const here = usePathname();
  const dialog = (
    <Dialog
      open={reason !== null}
      onOpenChange={(open) => !open && setReason(null)}
      title={t('signInTitle')}
      description={reason ? t(`signInBody.${reason}`) : undefined}
      confirmLabel={t('signIn')}
      cancelLabel={t('notNow')}
      onConfirm={() => router.push(withReturnTo('/login', here))}
    >
      <p className="mt-4 text-sm text-muted">
        {t('newHere')}{' '}
        <Link href={withReturnTo('/register', here)} className="font-medium text-primary hover:underline">
          {t('createAccount')}
        </Link>
      </p>
    </Dialog>
  );
  return { prompt: setReason, dialog };
}
