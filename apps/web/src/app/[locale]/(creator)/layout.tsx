'use client';

import { PenLine } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AppShell } from '@/components/layouts/app-shell';
import { PublicHeader } from '@/components/layouts/public-header';
import { RequireAuth } from '@/components/shared/require-auth';

export default function CreatorLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');

  return (
    <RequireAuth creator>
      <PublicHeader />
      <main id="main">
        <AppShell
          title={t('creator')}
          links={[{ href: '/creator', label: t('creator'), icon: PenLine }]}
        >
          {children}
        </AppShell>
      </main>
    </RequireAuth>
  );
}
