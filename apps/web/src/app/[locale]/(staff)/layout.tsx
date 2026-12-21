'use client';

import { BarChart3, FolderTree, Inbox, Search, Shapes, ShieldAlert, ShieldCheck, Tags, UsersRound } from 'lucide-react';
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
  if (hasPermission(user, 'editorial.queue.read')) {
    links.push({ href: '/admin/editorial', label: t('editorial'), icon: Inbox });
  }
  if (hasPermission(user, 'comment.moderation.queue.read')) {
    links.push({ href: '/admin/moderation', label: t('moderation'), icon: ShieldAlert });
  }
  if (hasPermission(user, 'author.read')) {
    links.push({ href: '/admin/authors', label: t('authors'), icon: UsersRound });
  }
  if (hasPermission(user, 'topic.manage')) {
    links.push({ href: '/admin/topics', label: t('topics'), icon: Shapes });
  }
  if (hasPermission(user, 'category.manage')) {
    links.push({ href: '/admin/categories', label: t('categories'), icon: FolderTree });
  }
  if (hasPermission(user, 'tag.manage')) {
    links.push({ href: '/admin/tags', label: t('tags'), icon: Tags });
  }
  if (hasPermission(user, 'analytics.read.aggregate')) {
    links.push({ href: '/admin/analytics', label: t('analytics'), icon: BarChart3 });
  }
  if (hasPermission(user, 'analytics.read.aggregate') || hasPermission(user, 'search.dictionary.manage')) {
    links.push({ href: '/admin/search', label: t('searchAdmin'), icon: Search });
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
