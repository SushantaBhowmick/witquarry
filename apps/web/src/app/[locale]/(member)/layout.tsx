'use client';

import { Activity, Bookmark, History, LayoutDashboard, MessageSquare, MonitorSmartphone, Settings, Users } from 'lucide-react';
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
            { href: '/me', label: t('overview'), icon: LayoutDashboard },
            { href: '/me/bookmarks', label: t('bookmarks'), icon: Bookmark },
            { href: '/me/history', label: t('history'), icon: History },
            { href: '/me/following', label: t('following'), icon: Users },
            { href: '/me/activity', label: t('activity'), icon: Activity },
            { href: '/me/comments', label: t('comments'), icon: MessageSquare },
            { href: '/me/settings', label: t('settings'), icon: Settings },
            { href: '/me/sessions', label: t('sessions'), icon: MonitorSmartphone },
          ]}
        >
          {children}
        </AppShell>
      </main>
    </RequireAuth>
  );
}
