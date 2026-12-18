'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isPasswordStrong } from '@/lib/auth/password-policy';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useApiErrorMessage } from './use-api-error';
import { NewPasswordField } from './password-field';
import { ResendVerification } from './resend-verification';

/** Survives remounts: the token is stripped from the URL on first read, so later mounts can't see it. */
let takenToken: { pathname: string; token: string } | null = null;

function takeTokenFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const url = new URL(window.location.href);
  const token = url.searchParams.get('token');
  if (token) {
    takenToken = { pathname: url.pathname, token };
    url.searchParams.delete('token');
    window.history.replaceState({}, '', url.pathname + url.search);
    return token;
  }
  return takenToken?.pathname === url.pathname ? takenToken.token : null;
}

function forgetToken() {
  takenToken = null;
}

function useUrlToken(): string | null {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    setToken(takeTokenFromUrl());
  }, []);
  return token;
}

export function VerifyEmailForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const router = useRouter();
  const token = useUrlToken();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!token || pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/verify-email', {
        method: 'POST',
        body: { token },
        retry: false,
      });
      forgetToken();
      setDone(true);
      setTimeout(() => router.replace('/login'), 1200);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('verifyTitle')}</h1>
      <p className="mt-2 text-muted">{t('verifySubtitle')}</p>
      {done ? (
        <p className="mt-6 text-success" role="status">
          {t('verifySuccess')}
        </p>
      ) : token && !error ? (
        <form className="mt-6" onSubmit={onSubmit}>
          <Button type="submit" className="w-full" loading={pending}>
            {t('verifySubmit')}
          </Button>
        </form>
      ) : (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-error" role="alert">
            {error ?? t('verifyMissing')}
          </p>
          <p className="text-sm text-muted">{t('verifyFailedHint')}</p>
          <ResendVerification />
        </div>
      )}
      <p className="mt-4 text-sm">
        <Link href="/login" className="text-muted">
          {t('loginLink')}
        </Link>
      </p>
    </Card>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: { email },
        retry: false,
      });
      setAccepted(true);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('forgotTitle')}</h1>
      <p className="mt-2 text-muted">{t('forgotSubtitle')}</p>
      {accepted ? (
        <p className="mt-6 text-success" role="status">
          {t('forgotAccepted')}
        </p>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <FormField id="email" label={t('email')}>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormField>
          {error ? (
            <p className="text-sm text-error" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" loading={pending}>
            {t('forgotSubmit')}
          </Button>
        </form>
      )}
      <div className="mt-4 flex flex-col gap-2 text-sm">
        <Link href="/login" className="text-primary">
          {t('loginLink')}
        </Link>
        <Link href="/register" className="text-muted">
          {t('registerLink')}
        </Link>
      </div>
    </Card>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const router = useRouter();
  const token = useUrlToken();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!token || pending) {
      return;
    }
    if (!isPasswordStrong(password)) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: { token, password },
        retry: false,
      });
      forgetToken();
      setDone(true);
      setTimeout(() => router.replace('/login'), 1200);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('resetTitle')}</h1>
      {!token ? (
        <p className="mt-6 text-error" role="alert">
          {t('resetMissing')}
        </p>
      ) : done ? (
        <p className="mt-6 text-success" role="status">
          {t('resetSuccess')}
        </p>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
          <NewPasswordField value={password} onChange={setPassword} />
          {error ? (
            <p className="text-sm text-error" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" loading={pending}>
            {t('resetSubmit')}
          </Button>
        </form>
      )}
      <p className="mt-4 text-sm">
        <Link href="/login" className="text-muted">
          {t('loginLink')}
        </Link>
      </p>
    </Card>
  );
}
