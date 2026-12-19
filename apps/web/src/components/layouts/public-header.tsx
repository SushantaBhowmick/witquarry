'use client';

import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorSmartphone,
  PenLine,
  Settings,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { displayName, isAuthor, isStaff } from '@/lib/auth/types';
import { BrandLogo } from '@/components/brand/logo';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const noopSubscribe = () => () => {};

/** False during SSR and hydration, true afterwards; avoids rendering session-dependent UI on the server. */
function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

type MenuLink = { href: string; label: string; icon: LucideIcon };

export function PublicHeader() {
  const t = useTranslations('nav');
  const auth = useAuth();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const signedIn =
    hydrated &&
    (auth.status === 'authenticated' || auth.status === 'mfa_enrollment_required');
  const user = signedIn ? auth.user : null;

  const links: MenuLink[] = [
    { href: '/me', label: t('overview'), icon: LayoutDashboard },
    { href: '/me/settings', label: t('settings'), icon: Settings },
    { href: '/me/sessions', label: t('sessions'), icon: MonitorSmartphone },
  ];
  if (user && isAuthor(user.roles)) {
    links.push({ href: '/creator', label: t('creator'), icon: PenLine });
  }
  if (user && isStaff(user.roles)) {
    links.push({ href: '/admin', label: t('admin'), icon: ShieldCheck });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
      <Container className="flex h-16 items-center justify-between gap-4">
        <BrandLogo wordmarkClassName="text-[1.375rem]" markClassName="size-8" />

        <nav className="hidden items-center gap-1 md:flex" aria-label={t('menu')}>
          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="group flex max-w-64 items-center gap-2.5 rounded-full py-1 pr-2.5 pl-1 text-sm transition-colors hover:bg-surface-muted data-[state=open]:bg-surface-muted"
                aria-label={t('userMenu')}
              >
                <Avatar name={displayName(user)} src={user.avatarUrl} size="sm" />
                <span className="truncate font-medium text-foreground">{displayName(user)}</span>
                <ChevronDown
                  className="size-4 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180"
                  aria-hidden
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel className="flex items-center gap-3">
                  <Avatar name={displayName(user)} src={user.avatarUrl} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {displayName(user)}
                    </span>
                    <span className="block truncate text-xs font-normal text-muted">{user.email}</span>
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {links.map((link) => (
                  <DropdownMenuItem key={link.href} asChild>
                    <Link href={link.href}>
                      <link.icon aria-hidden />
                      {link.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void auth.logout()}>
                  <LogOut aria-hidden />
                  {t('logout')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/login">{t('login')}</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/register">{t('register')}</Link>
              </Button>
            </>
          )}
        </nav>

        <Button
          className="md:hidden"
          variant="ghost"
          size="icon-sm"
          aria-label={t('menu')}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="!size-5" /> : <Menu className="!size-5" />}
        </Button>
      </Container>

      {open ? (
        <div id="mobile-menu" className="animate-menu-in border-t border-border bg-surface md:hidden">
          <Container className="py-3">
            {user ? (
              <>
                <div className="flex items-center gap-3 px-1 py-2">
                  <Avatar name={displayName(user)} src={user.avatarUrl} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{displayName(user)}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                  </div>
                </div>
                <div className="my-2 h-px bg-border" />
                <ul className="flex flex-col">
                  {links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="flex min-h-11 items-center gap-3 rounded-md px-2 text-sm text-foreground hover:bg-surface-muted"
                        onClick={() => setOpen(false)}
                      >
                        <link.icon className="size-4 text-muted" aria-hidden />
                        {link.label}
                      </Link>
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-sm text-foreground hover:bg-surface-muted"
                      onClick={() => {
                        setOpen(false);
                        void auth.logout();
                      }}
                    >
                      <LogOut className="size-4 text-muted" aria-hidden />
                      {t('logout')}
                    </button>
                  </li>
                </ul>
              </>
            ) : (
              <div className="flex flex-col gap-2 py-1">
                <Button asChild variant="secondary" className="w-full">
                  <Link href="/login" onClick={() => setOpen(false)}>
                    {t('login')}
                  </Link>
                </Button>
                <Button asChild className="w-full">
                  <Link href="/register" onClick={() => setOpen(false)}>
                    {t('register')}
                  </Link>
                </Button>
              </div>
            )}
          </Container>
        </div>
      ) : null}
    </header>
  );
}
