'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AppShell } from '@/components/layouts/app-shell';
import { PublicHeader } from '@/components/layouts/public-header';
import { RequireAuth } from '@/components/shared/require-auth';

export default function MemberLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');

  return (
    <RequireAuth>
      <PublicHeader />
      <main id="main">
        <AppShell
          title={t('account')}
          links={[
            { href: '/me', label: t('account') },
            { href: '/me/settings', label: t('settings') },
            { href: '/me/sessions', label: t('sessions') },
          ]}
        >
          {children}
        </AppShell>
      </main>
    </RequireAuth>
  );
}
