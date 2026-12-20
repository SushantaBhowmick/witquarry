'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth/provider';
import { landingPath, splitLocalePath } from '@/lib/auth/landing';
import { sanitizeReturnTo, withReturnTo } from '@/lib/auth/return-to';
import { takeVerifiedEmail } from '@/lib/auth/verified-email';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { isApiError } from '@/lib/api/errors';
import { AuthFooter, AuthHeading } from './auth-heading';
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
  const [justVerified, setJustVerified] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (params.get('verified') !== '1') {
      return;
    }
    const verifiedEmail = takeVerifiedEmail();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads device storage once after mount
    setJustVerified(true);
    if (verifiedEmail) {
      setEmail(verifiedEmail);
      document.getElementById('password')?.focus();
    }
  }, [params]);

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
      const returnTo = params.get('returnTo');
      const carried = returnTo ? sanitizeReturnTo(returnTo, locale) : null;
      if (result.status === 'mfa_required') {
        router.replace(withReturnTo('/mfa/verify', carried));
        return;
      }
      if (result.status === 'mfa_enrollment_required') {
        router.replace(withReturnTo('/mfa/enroll', carried));
        return;
      }
      const target = splitLocalePath(await landingPath(returnTo, locale));
      router.replace(target.pathname, { locale: target.locale });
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
    <div>
      <AuthHeading title={t('loginTitle')} subtitle={t('loginSubtitle')} />
      {justVerified && !error ? (
        <Alert tone="success" className="mb-6">
          {t('verifiedLoginNotice')}
        </Alert>
      ) : null}
      <form className="space-y-5" onSubmit={onSubmit}>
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
        <FormField
          id="password"
          label={t('password')}
          action={
            <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
              {t('forgotLink')}
            </Link>
          }
        >
          <PasswordInput
            id="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" size="lg" className="w-full" loading={pending}>
          {t('submitLogin')}
        </Button>
      </form>
      {unverifiedEmail ? (
        <div className="mt-5 rounded-md border border-border bg-surface-muted/60 p-4">
          <p className="mb-3 text-sm text-muted">{t('notVerifiedPrompt')}</p>
          <ResendVerification key={unverifiedEmail} email={unverifiedEmail} />
        </div>
      ) : null}
      <AuthFooter>
        <Link href="/register" className="font-medium text-primary hover:underline">
          {t('registerLink')}
        </Link>
      </AuthFooter>
    </div>
  );
}
