'use client';

import { Shapes, ShieldCheck, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AppShell, type ShellLink } from '@/components/layouts/app-shell';
import { PublicHeader } from '@/components/layouts/public-header';
import { RequireAuth } from '@/components/shared/require-auth';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/auth/types';

export default function StaffLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const { user } = useAuth();
  const links: ShellLink[] = [{ href: '/admin', label: t('admin'), icon: ShieldCheck }];
  if (hasPermission(user, 'author.read')) {
    links.push({ href: '/admin/authors', label: t('authors'), icon: UsersRound });
  }
  if (hasPermission(user, 'topic.manage')) {
    links.push({ href: '/admin/topics', label: t('topics'), icon: Shapes });
  }

  return (
    <RequireAuth staff>
      <PublicHeader />
      <main id="main">
        <AppShell title={t('admin')} links={links}>
          {children}
        </AppShell>
      </main>
    </RequireAuth>
  );
}
