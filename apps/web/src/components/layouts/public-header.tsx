'use client';

import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorSmartphone,
  PenLine,
  Search,
  Settings,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { displayName, isAuthor, isStaff } from '@/lib/auth/types';
import { cn } from '@/lib/utils';
import { WriteLink, useHydrated } from '@/features/public/viewer';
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

type MenuLink = { href: string; label: string; icon: LucideIcon };
export type HeaderCategory = { slug: string; name: string };

function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function PublicHeader({ categories = [] }: { categories?: HeaderCategory[] }) {
  const t = useTranslations('nav');
  const p = useTranslations('public');
  const auth = useAuth();
  const pathname = usePathname();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const signedIn =
    hydrated &&
    (auth.status === 'authenticated' || auth.status === 'mfa_enrollment_required');
  const user = signedIn ? auth.user : null;
  // Sign-in prompts wait for the session check so signed-in readers never see them flash.
  const guest = hydrated && !signedIn && auth.status !== 'loading';

  const sections = [
    { href: '/articles', label: p('discover') },
    { href: '/categories', label: p('categories') },
    { href: '/authors', label: p('authors') },
  ];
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
  const close = () => setOpen(false);

  return (
    <header
      className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          close();
          event.currentTarget.querySelector<HTMLElement>('[aria-controls="mobile-menu"]')?.focus();
        }
      }}
    >
      <Container className="flex h-16 items-center gap-2">
        <BrandLogo wordmarkClassName="text-[1.375rem]" markClassName="size-8" />

        <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label={p('primaryNav')}>
          {sections.map((section) => (
            <Link
              key={section.href}
              href={section.href}
              aria-current={isCurrent(pathname, section.href) ? 'page' : undefined}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted transition-colors hover:text-foreground aria-[current=page]:text-foreground"
            >
              {section.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <Button asChild variant="ghost" size="icon-sm" aria-label={p('search')}>
            <Link href="/search">
              <Search className="!size-[1.125rem]" aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <WriteLink>
              <PenLine aria-hidden />
              {p('write')}
            </WriteLink>
          </Button>

          <div className="ml-1 hidden items-center gap-1 md:flex">
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="group flex max-w-56 items-center gap-2 rounded-full py-1 pr-2.5 pl-1 text-sm transition-colors hover:bg-surface-muted data-[state=open]:bg-surface-muted"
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
              <div className={cn('flex items-center gap-1', !guest && 'invisible')} aria-hidden={!guest || undefined}>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login" tabIndex={guest ? undefined : -1}>
                    {t('login')}
                  </Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/register" tabIndex={guest ? undefined : -1}>
                    {t('register')}
                  </Link>
                </Button>
              </div>
            )}
          </div>

          <Button
            className="lg:hidden"
            variant="ghost"
            size="icon-sm"
            aria-label={t('menu')}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="!size-5" /> : <Menu className="!size-5" />}
          </Button>
        </div>
      </Container>

      {categories.length > 0 ? (
        <div className="hidden border-t border-border md:block">
          <Container>
            <nav aria-label={p('categoryNav')} className="flex h-11 items-center gap-6 overflow-x-auto text-sm">
              {categories.map((category) => {
                const href = `/categories/${category.slug}`;
                return (
                  <Link
                    key={category.slug}
                    href={href}
                    aria-current={isCurrent(pathname, href) ? 'page' : undefined}
                    className="shrink-0 text-muted transition-colors hover:text-foreground aria-[current=page]:font-medium aria-[current=page]:text-primary"
                  >
                    {category.name}
                  </Link>
                );
              })}
            </nav>
          </Container>
        </div>
      ) : null}

      {open ? (
        <div
          id="mobile-menu"
          className="animate-menu-in max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-surface lg:hidden"
        >
          <Container className="py-3">
            <nav aria-label={p('primaryNav')}>
              <ul className="flex flex-col">
                {[...sections, { href: '/search', label: p('search') }].map((section) => (
                  <li key={section.href}>
                    <Link
                      href={section.href}
                      onClick={close}
                      aria-current={isCurrent(pathname, section.href) ? 'page' : undefined}
                      className="flex min-h-11 items-center rounded-md px-2 text-[0.9375rem] font-medium text-foreground hover:bg-surface-muted aria-[current=page]:text-primary"
                    >
                      {section.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <WriteLink
                    onClick={close}
                    className="flex min-h-11 items-center gap-2 rounded-md px-2 text-[0.9375rem] font-medium text-foreground hover:bg-surface-muted"
                  >
                    <PenLine className="size-4 text-muted" aria-hidden />
                    {p('write')}
                  </WriteLink>
                </li>
              </ul>
            </nav>
            {categories.length > 0 ? (
              <>
                <p className="mt-3 px-2 text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
                  {p('categories')}
                </p>
                <ul className="mt-1 flex flex-wrap gap-x-1 gap-y-0.5">
                  {categories.map((category) => (
                    <li key={category.slug}>
                      <Link
                        href={`/categories/${category.slug}`}
                        onClick={close}
                        className="flex min-h-10 items-center rounded-md px-2 text-sm text-muted hover:bg-surface-muted hover:text-foreground"
                      >
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <div className="my-3 h-px bg-border" />
            {user ? (
              <>
                <div className="flex items-center gap-3 px-1 py-2">
                  <Avatar name={displayName(user)} src={user.avatarUrl} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{displayName(user)}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                  </div>
                </div>
                <ul className="flex flex-col">
                  {links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="flex min-h-11 items-center gap-3 rounded-md px-2 text-sm text-foreground hover:bg-surface-muted"
                        onClick={close}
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
                        close();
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
              <div className={cn('flex flex-col gap-2 py-1', !guest && 'invisible')}>
                <Button asChild variant="secondary" className="w-full">
                  <Link href="/login" onClick={close}>
                    {t('login')}
                  </Link>
                </Button>
                <Button asChild className="w-full">
                  <Link href="/register" onClick={close}>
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
