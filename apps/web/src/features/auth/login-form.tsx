'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { sanitizeReturnTo } from '@/lib/auth/return-to';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { isApiError } from '@/lib/api/errors';
import { ResendVerification } from './resend-verification';
import { useApiErrorMessage } from './use-api-error';

export function LoginForm() {
  const t = useTranslations('auth');
  const auth = useAuth();
  const router = useRouter();
  const locale = useLocale();
  const params = useSearchParams();
  const messageFor = useApiErrorMessage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setPending(true);
    setError(null);
    setUnverifiedEmail(null);
    try {
      const result = await auth.login(email, password);
      const returnTo = sanitizeReturnTo(params.get('returnTo'), locale);
      if (result.status === 'mfa_required') {
        router.replace('/mfa/verify');
        return;
      }
      if (result.status === 'mfa_enrollment_required') {
        router.replace('/mfa/enroll');
        return;
      }
      const [, targetLocale, ...rest] = returnTo.split('/');
      router.replace(`/${rest.join('/')}`, { locale: targetLocale });
    } catch (err) {
      setError(messageFor(err));
      if (isApiError(err) && err.code === 'EMAIL_NOT_VERIFIED') {
        setUnverifiedEmail(email.trim());
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('loginTitle')}</h1>
      <p className="mt-2 text-muted">{t('loginSubtitle')}</p>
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
        <FormField id="password" label={t('password')}>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        {error ? (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={pending}>
          {t('submitLogin')}
        </Button>
      </form>
      {unverifiedEmail ? (
        <div className="mt-4 rounded-[10px] border border-border bg-canvas p-4">
          <p className="mb-3 text-sm text-muted">{t('notVerifiedPrompt')}</p>
          <ResendVerification key={unverifiedEmail} email={unverifiedEmail} />
        </div>
      ) : null}
      <div className="mt-4 flex flex-col gap-2 text-sm">
        <Link href="/forgot-password" className="text-primary">
          {t('forgotLink')}
        </Link>
        <Link href="/register" className="text-muted">
          {t('registerLink')}
        </Link>
      </div>
    </Card>
  );
}
