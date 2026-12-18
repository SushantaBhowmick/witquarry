'use client';

import { Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { displayName } from '@/lib/auth/types';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';

export type ShellLink = {
  href: string;
  label: string;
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
  const t = useTranslations('nav');
  const account = useTranslations('account');
  const auth = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const activeHref = links
    .filter((link) => pathname === link.href || pathname.startsWith(`${link.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const nav = (
    <nav className="flex flex-col gap-1" aria-label={title}>
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={cn(
            'rounded-[10px] px-3 py-2 text-sm',
            link.href === activeHref
              ? 'bg-primary/10 text-primary'
              : 'text-muted hover:bg-canvas hover:text-foreground',
          )}
          onClick={() => setOpen(false)}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="page-shell grid gap-6 py-8 lg:grid-cols-[var(--sidebar)_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-6 rounded-[12px] border border-border bg-surface p-4">
          {auth.user ? (
            <div className="mb-4 flex items-center gap-3 border-b border-border pb-4">
              <Avatar name={displayName(auth.user)} />
              <div className="min-w-0">
                <p className="text-xs text-muted">{account('signedInAs')}</p>
                <p className="truncate text-sm font-medium">{displayName(auth.user)}</p>
              </div>
            </div>
          ) : null}
          <p className="mb-4 font-serif text-lg">{title}</p>
          {nav}
        </div>
      </aside>
      <div>
        <div className="mb-4 flex items-center justify-between lg:hidden">
          <p className="font-serif text-lg">{title}</p>
          <Button
            variant="secondary"
            size="icon"
            aria-label={t('menu')}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </Button>
        </div>
        {open ? (
          <div className="mb-6 rounded-[12px] border border-border bg-surface p-4 lg:hidden">
            {nav}
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
