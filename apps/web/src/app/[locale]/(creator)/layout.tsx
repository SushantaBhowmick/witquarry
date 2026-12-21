'use client';

import { BarChart3, FileText, LayoutDashboard, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AppShell } from '@/components/layouts/app-shell';
import { PublicHeader } from '@/components/layouts/public-header';
import { RequireAuth } from '@/components/shared/require-auth';

// Open to any signed-in user: the pages themselves show the author state,
// so suspended or inactive authors still see why their tools are unavailable.
export default function CreatorLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');

  return (
    <RequireAuth>
      <PublicHeader />
      <main id="main">
        <AppShell
          title={t('creator')}
          links={[
            { href: '/creator', label: t('dashboard'), icon: LayoutDashboard },
            { href: '/creator/articles', label: t('articles'), icon: FileText },
            { href: '/creator/analytics', label: t('analytics'), icon: BarChart3 },
            { href: '/creator/profile', label: t('creatorProfile'), icon: UserRound },
          ]}
        >
          {children}
        </AppShell>
      </main>
    </RequireAuth>
  );
}
