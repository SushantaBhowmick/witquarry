'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { PasswordInput } from '@/components/ui/password-input';
import { NewPasswordField } from '@/features/auth/password-field';
import { ProfileForm } from './profile-form';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { isPasswordStrong } from '@/lib/auth/password-policy';

export function SecuritySettings() {
  const t = useTranslations('account');
  const session = useAuth();
  const messageFor = useApiErrorMessage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (!isPasswordStrong(password)) {
      return;
    }
    setPending(true);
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
    } catch (error) {
      toast.error(messageFor(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('settingsTitle')} />
      <ProfileForm />
      <Card>
        <h2 className="font-serif text-2xl">{t('changePassword')}</h2>
        <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
          <FormField id="current" label={t('currentPassword')}>
            <PasswordInput
              id="current"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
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
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </FormField>
          ) : null}
          <Button type="submit" loading={pending}>
            {t('changePassword')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
