'use client';

import { Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { displayName, isAuthor, isStaff } from '@/lib/auth/types';
import { BrandLogo } from '@/components/brand/logo';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';

export function PublicHeader() {
  const t = useTranslations('nav');
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);
  const signedIn =
    ready &&
    (auth.status === 'authenticated' ||
      auth.status === 'mfa_enrollment_required');

  return (
    <header className="border-b border-border bg-surface/90 backdrop-blur">
      <Container className="flex h-16 items-center justify-between gap-4">
        <BrandLogo />
        <nav className="hidden items-center gap-3 md:flex" aria-label="Primary">
          {signedIn ? (
            <>
              {auth.user ? (
                <Link
                  href="/me"
                  className="mr-1 flex max-w-56 items-center gap-2 rounded-[10px] px-2 py-1.5 text-sm text-foreground hover:bg-canvas"
                  aria-label={t('account')}
                >
                  <Avatar name={displayName(auth.user)} className="size-8 text-xs" />
                  <span className="truncate font-medium">{displayName(auth.user)}</span>
                </Link>
              ) : null}
              {auth.user && isAuthor(auth.user.roles) ? (
                <Button asChild variant="ghost">
                  <Link href="/creator">{t('creator')}</Link>
                </Button>
              ) : null}
              {auth.user && isStaff(auth.user.roles) ? (
                <Button asChild variant="ghost">
                  <Link href="/admin">{t('admin')}</Link>
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => void auth.logout()}>
                {t('logout')}
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost">
                <Link href="/login">{t('login')}</Link>
              </Button>
              <Button asChild>
                <Link href="/register">{t('register')}</Link>
              </Button>
            </>
          )}
        </nav>
        <Button
          className="md:hidden"
          variant="ghost"
          size="icon"
          aria-label={t('menu')}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
      </Container>
      {open ? (
        <div className="border-t border-border bg-surface md:hidden">
          <Container className="flex flex-col gap-2 py-4">
            {signedIn ? (
              <>
                <Link
                  href="/me"
                  className="flex items-center gap-2"
                  onClick={() => setOpen(false)}
                >
                  {auth.user ? (
                    <Avatar name={displayName(auth.user)} className="size-8 text-xs" />
                  ) : null}
                  <span>{auth.user ? displayName(auth.user) : t('account')}</span>
                </Link>
                <button type="button" onClick={() => void auth.logout()}>
                  {t('logout')}
                </button>
              </>
            ) : (
              <>
                <Link href="/login" onClick={() => setOpen(false)}>
                  {t('login')}
                </Link>
                <Link href="/register" onClick={() => setOpen(false)}>
                  {t('register')}
                </Link>
              </>
            )}
          </Container>
        </div>
      ) : null}
    </header>
  );
}
