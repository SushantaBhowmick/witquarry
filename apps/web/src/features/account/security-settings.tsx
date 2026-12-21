'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { PasswordInput } from '@/components/ui/password-input';
import { NewPasswordField } from '@/features/auth/password-field';
import { AccountPrivacySettings } from '@/features/analytics/privacy-preferences';
import { ReadingPreferences } from '@/features/preferences/reading-preferences';
import { ProfileForm } from './profile-form';
import { ProfilePhoto } from './profile-photo';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { isPasswordStrong } from '@/lib/auth/password-policy';

export function SecuritySettings() {
  const t = useTranslations('account');
  const session = useAuth();
  const messageFor = useApiErrorMessage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const canSubmit = currentPassword.length > 0 && isPasswordStrong(password);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSubmit) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: {
          currentPassword,
          password,
          ...(code ? { code } : {}),
        },
        csrf: true,
      });
      toast.success(t('passwordChanged'));
      setCurrentPassword('');
      setPassword('');
      setCode('');
      await session.refresh();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('settingsTitle')} />
      <ProfilePhoto />
      <ProfileForm />
      <AccountPrivacySettings />
      <ReadingPreferences />
      <SectionCard
        title={t('changePassword')}
        description={t('passwordSubtitle')}
        footer={
          <Button type="submit" form="password-form" loading={pending} disabled={!canSubmit}>
            {t('changePassword')}
          </Button>
        }
      >
        <form id="password-form" className="max-w-md space-y-5" onSubmit={onSubmit} noValidate>
          <FormField id="current" label={t('currentPassword')}>
            <PasswordInput
              id="current"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                setError(null);
              }}
            />
          </FormField>
          <NewPasswordField
            id="next"
            label={t('newPassword')}
            value={password}
            onChange={setPassword}
          />
          {session.user?.mfaEnrolled ? (
            <FormField id="code" label={t('mfaCodeOptional')}>
              <Input
                id="code"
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
        </form>
      </SectionCard>
    </div>
  );
}
