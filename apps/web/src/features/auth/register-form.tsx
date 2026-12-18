'use client';

import { MailCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  isPasswordStrong,
  passwordRuleFailures,
  type PasswordRuleKey,
} from '@/lib/auth/password-policy';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { ResendVerification } from './resend-verification';
import { useApiErrorMessage } from './use-api-error';

export function RegisterForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [touchedPassword, setTouchedPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedEmail, setAcceptedEmail] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const passwordFailures = useMemo(
    () => passwordRuleFailures(password),
    [password],
  );
  const passwordError =
    (touchedPassword || password.length > 0) && passwordFailures.length > 0
      ? passwordFailures.map((key) => ruleMessage(t, key)).join(' ')
      : undefined;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setTouchedPassword(true);
    const trimmedName = fullName.trim().replace(/\s+/gu, ' ');
    if (!/[\p{L}\p{M}]/u.test(trimmedName)) {
      setError(t('fullNameRequired'));
      return;
    }
    if (!isPasswordStrong(password)) {
      setError(null);
      return;
    }
    setPending(true);
    setError(null);
    const trimmedEmail = email.trim();
    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: { fullName: trimmedName, email: trimmedEmail, password },
        retry: false,
      });
      setPassword('');
      setTouchedPassword(false);
      setAcceptedEmail(trimmedEmail);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  if (acceptedEmail) {
    return (
      <Card>
        <div
          aria-hidden
          className="mb-5 grid size-12 place-items-center rounded-full bg-primary/10 text-primary"
        >
          <MailCheck className="size-6" />
        </div>
        <h1 className="font-serif text-3xl">{t('checkEmailTitle')}</h1>
        <p className="mt-3 text-foreground" role="status">
          {t('checkEmailBody', { email: acceptedEmail })}
        </p>
        <p className="mt-2 text-sm text-muted">{t('checkEmailHint')}</p>
        <div className="mt-6">
          <ResendVerification email={acceptedEmail} startCooledDown />
        </div>
        <div className="mt-4 flex flex-col gap-2 text-sm">
          <button
            type="button"
            className="text-left text-primary hover:underline"
            onClick={() => setAcceptedEmail(null)}
          >
            {t('useDifferentEmail')}
          </button>
          <Link href="/login" className="text-muted">
            {t('loginLink')}
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('registerTitle')}</h1>
      <p className="mt-2 text-muted">{t('registerSubtitle')}</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
          <FormField id="fullName" label={t('fullName')}>
            <Input
              id="fullName"
              type="text"
              autoComplete="name"
              required
              maxLength={120}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
          </FormField>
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
            hint={t('passwordHint')}
            error={passwordError}
          >
            <PasswordInput
              id="password"
              autoComplete="new-password"
              required
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_LENGTH}
              value={password}
              aria-invalid={Boolean(passwordError)}
              onBlur={() => setTouchedPassword(true)}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormField>
          {error ? (
            <p className="text-sm text-error" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" loading={pending}>
            {t('submitRegister')}
          </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link href="/login" className="text-muted">
          {t('loginLink')}
        </Link>
      </p>
    </Card>
  );
}

function ruleMessage(
  t: ReturnType<typeof useTranslations<'auth'>>,
  key: PasswordRuleKey,
): string {
  switch (key) {
    case 'min':
      return t('passwordRuleMin');
    case 'upper':
      return t('passwordRuleUpper');
    case 'lower':
      return t('passwordRuleLower');
    case 'number':
      return t('passwordRuleNumber');
    case 'special':
      return t('passwordRuleSpecial');
  }
}
