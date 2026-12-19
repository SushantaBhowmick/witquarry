'use client';

import type { LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { displayName } from '@/lib/auth/types';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';

export type ShellLink = {
  href: string;
  label: string;
  icon?: LucideIcon;
};

export function AppShell({
  title,
  links,
  children,
}: {
  title: string;
  links: ShellLink[];
  children: ReactNode;
}) {
  const account = useTranslations('account');
  const auth = useAuth();
  const pathname = usePathname();
  const activeHref = links
    .filter((link) => pathname === link.href || pathname.startsWith(`${link.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="page-shell grid gap-6 py-6 md:py-10 lg:grid-cols-[var(--sidebar)_minmax(0,1fr)] lg:gap-10">
      <aside className="hidden lg:block">
        <div className="sticky top-24">
          {auth.user ? (
            <div className="mb-6 flex items-center gap-3 px-2">
              <Avatar name={displayName(auth.user)} src={auth.user.avatarUrl} />
              <div className="min-w-0">
                <p className="text-xs text-muted">{account('signedInAs')}</p>
                <p className="truncate text-sm font-medium text-foreground">
                  {displayName(auth.user)}
                </p>
              </div>
            </div>
          ) : null}
          <p className="mb-2 px-3 text-[0.6875rem] font-semibold tracking-[0.1em] text-subtle uppercase">
            {title}
          </p>
          <nav className="flex flex-col gap-0.5" aria-label={title}>
            {links.map((link) => {
              const active = link.href === activeHref;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors',
                    active
                      ? 'bg-primary-soft font-medium text-primary before:absolute before:inset-y-2 before:-left-0 before:w-[3px] before:rounded-full before:bg-primary'
                      : 'text-muted hover:bg-surface-muted hover:text-foreground',
                  )}
                >
                  {link.icon ? <link.icon className="size-4 shrink-0" aria-hidden /> : null}
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </aside>

      <div className="min-w-0">
        <nav
          aria-label={title}
          className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] lg:hidden"
        >
          {links.map((link) => {
            const active = link.href === activeHref;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  '-mb-px flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap transition-colors',
                  active
                    ? 'border-primary font-medium text-primary'
                    : 'border-transparent text-muted hover:text-foreground',
                )}
              >
                {link.icon ? <link.icon className="size-4" aria-hidden /> : null}
                {link.label}
              </Link>
            );
          })}
        </nav>
        {children}
      </div>
    </div>
  );
}
