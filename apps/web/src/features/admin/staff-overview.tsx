'use client';

import { BarChart3, ChevronRight, FolderTree, Inbox, Search, Shapes, ShieldAlert, ShieldCheck, Tags, UsersRound, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/auth/types';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';

export function StaffOverview() {
  const t = useTranslations('staff');
  const { user } = useAuth();
  const modules: Array<{ href: string; icon: LucideIcon; title: string; body: string }> = [];
  if (hasPermission(user, 'editorial.queue.read')) {
    modules.push({ href: '/admin/editorial', icon: Inbox, title: t('editorialCard'), body: t('editorialCardBody') });
  }
  if (hasPermission(user, 'comment.moderation.queue.read')) {
    modules.push({ href: '/admin/moderation', icon: ShieldAlert, title: t('moderationCard'), body: t('moderationCardBody') });
  }
  if (hasPermission(user, 'author.read')) {
    modules.push({ href: '/admin/authors', icon: UsersRound, title: t('authorsCard'), body: t('authorsCardBody') });
  }
  if (hasPermission(user, 'topic.manage')) {
    modules.push({ href: '/admin/topics', icon: Shapes, title: t('topicsCard'), body: t('topicsCardBody') });
  }
  if (hasPermission(user, 'category.manage')) {
    modules.push({ href: '/admin/categories', icon: FolderTree, title: t('categoriesCard'), body: t('categoriesCardBody') });
  }
  if (hasPermission(user, 'tag.manage')) {
    modules.push({ href: '/admin/tags', icon: Tags, title: t('tagsCard'), body: t('tagsCardBody') });
  }
  if (hasPermission(user, 'analytics.read.aggregate')) {
    modules.push({ href: '/admin/analytics', icon: BarChart3, title: t('analyticsCard'), body: t('analyticsCardBody') });
  }
  if (hasPermission(user, 'analytics.read.aggregate') || hasPermission(user, 'search.dictionary.manage')) {
    modules.push({ href: '/admin/search', icon: Search, title: t('searchCard'), body: t('searchCardBody') });
  }

  return (
    <div>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {modules.length === 0 ? (
        <EmptyState icon={ShieldCheck} title={t('empty')} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {modules.map((module) => (
            <li key={module.href}>
              <Link
                href={module.href}
                className="group flex h-full items-start gap-4 rounded-lg border border-border bg-surface p-5 shadow-xs transition-colors hover:border-border-strong hover:bg-surface-muted/40"
              >
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                  <module.icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-foreground">{module.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">{module.body}</span>
                </span>
                <ChevronRight className="mt-1 size-4 text-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
