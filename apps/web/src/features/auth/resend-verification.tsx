'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useApiErrorMessage } from './use-api-error';

const COOLDOWN_SECONDS = 60;

/** Requests a new verification link; shows an email field when none is known. */
export function ResendVerification({
  email: knownEmail,
  startCooledDown = false,
}: {
  email?: string;
  startCooledDown?: boolean;
}) {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const [email, setEmail] = useState(knownEmail ?? '');
  const [cooldown, setCooldown] = useState(startCooledDown ? COOLDOWN_SECONDS : 0);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || cooldown > 0) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/resend-verification', {
        method: 'POST',
        body: { email: email.trim() },
        retry: false,
      });
      setSent(true);
      setCooldown(COOLDOWN_SECONDS);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={onSubmit}>
      {knownEmail ? null : (
        <FormField id="resend-email" label={t('email')}>
          <Input
            id="resend-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>
      )}
      <Button
        type="submit"
        variant="secondary"
        className="w-full"
        loading={pending}
        disabled={cooldown > 0}
      >
        {cooldown > 0 ? t('resendCooldown', { seconds: cooldown }) : t('resendSubmit')}
      </Button>
      {sent ? (
        <p className="text-sm text-success" role="status">
          {t('resendAccepted')}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
