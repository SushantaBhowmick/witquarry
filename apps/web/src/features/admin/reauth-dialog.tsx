'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/provider';
import { Alert } from '@/components/ui/alert';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { useApiErrorMessage } from '@/features/auth/use-api-error';

/** Confirms a recent sign-in, then hands control back to retry the sensitive action. */
export function ReauthDialog({
  open,
  onOpenChange,
  onConfirmed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmed: () => void;
}) {
  const t = useTranslations('reauth');
  const common = useTranslations('common');
  const session = useAuth();
  const messageFor = useApiErrorMessage();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const needsCode = Boolean(session.user?.mfaEnrolled);

  function close(next: boolean) {
    if (!next) {
      setPassword('');
      setCode('');
      setError(null);
    }
    onOpenChange(next);
  }

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/reauthenticate', {
        method: 'POST',
        body: { password, ...(needsCode ? { code } : {}) },
        csrf: true,
      });
      close(false);
      onConfirmed();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={t('title')}
      description={t('body')}
      confirmLabel={t('confirm')}
      cancelLabel={common('cancel')}
      keepOpen
      loading={pending}
      confirmDisabled={!password || (needsCode && code.length !== 6)}
      onConfirm={() => void confirm()}
    >
      <div className="mt-5 space-y-4">
        <FormField id="reauth-password" label={t('password')}>
          <PasswordInput
            id="reauth-password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        {needsCode ? (
          <FormField id="reauth-code" label={t('code')}>
            <Input
              id="reauth-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="max-w-40 font-mono tracking-[0.3em]"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
          </FormField>
        ) : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
      </div>
    </Dialog>
  );
}
