'use client';

import { ArrowLeft, MailCheck } from 'lucide-react';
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
import { rememberPendingEmail } from '@/lib/auth/verified-email';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { AuthFooter, AuthHeading } from './auth-heading';
import { ResendVerification } from './resend-verification';
import { useApiErrorMessage } from './use-api-error';

export function RegisterForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const [fullName, setFullName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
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
      setNameError(t('fullNameRequired'));
      document.getElementById('fullName')?.focus();
      return;
    }
    if (!isPasswordStrong(password)) {
      setError(null);
      document.getElementById('password')?.focus();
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
      rememberPendingEmail(trimmedEmail);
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
      <div className="animate-rise-in">
        <AuthHeading
          icon={<MailCheck />}
          title={t('checkEmailTitle')}
          subtitle={t.rich('checkEmailBody', {
            email: acceptedEmail,
            b: (chunks) => <strong className="font-semibold break-all text-foreground">{chunks}</strong>,
          })}
        />
        <p className="-mt-4 mb-6 text-sm text-muted" role="status">
          {t('checkEmailHint')}
        </p>
        <ResendVerification email={acceptedEmail} startCooledDown />
        <button
          type="button"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          onClick={() => setAcceptedEmail(null)}
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t('useDifferentEmail')}
        </button>
        <AuthFooter>
          <Link href="/login" className="font-medium text-primary hover:underline">
            {t('loginLink')}
          </Link>
        </AuthFooter>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading title={t('registerTitle')} subtitle={t('registerSubtitle')} />
      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        <FormField id="fullName" label={t('fullName')} error={nameError ?? undefined}>
          <Input
            id="fullName"
            type="text"
            autoComplete="name"
            required
            maxLength={120}
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
              setNameError(null);
            }}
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
          hint={passwordError ? undefined : t('passwordHint')}
          error={passwordError}
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={PASSWORD_MAX_LENGTH}
            value={password}
            onBlur={() => setTouchedPassword(true)}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" size="lg" className="w-full" loading={pending}>
          {t('submitRegister')}
        </Button>
      </form>
      <AuthFooter>
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('loginLink')}
        </Link>
      </AuthFooter>
    </div>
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
