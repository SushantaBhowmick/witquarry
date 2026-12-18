'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import type { PublicUser } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useApiErrorMessage } from '@/features/auth/use-api-error';

export function ProfileForm() {
  const t = useTranslations('account');
  const auth = useTranslations('auth');
  const session = useAuth();
  const messageFor = useApiErrorMessage();
  const [fullName, setFullName] = useState(session.user?.fullName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const normalized = fullName.trim().replace(/\s+/gu, ' ');
  const unchanged = normalized === (session.user?.fullName ?? '');

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || unchanged) {
      return;
    }
    if (!/[\p{L}\p{M}]/u.test(normalized)) {
      setError(auth('fullNameRequired'));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const user = await apiRequest<PublicUser>('/auth/me', {
        method: 'PATCH',
        body: { fullName: normalized },
        csrf: true,
      });
      setFullName(user.fullName ?? '');
      await session.refresh();
      toast.success(t('nameSaved'));
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <SectionCard
      id="profile"
      title={t('profileTitle')}
      description={t('profileSubtitle')}
      footer={
        <Button type="submit" form="profile-form" loading={pending} disabled={unchanged}>
          {t('saveName')}
        </Button>
      }
    >
      <form id="profile-form" className="max-w-md space-y-5" onSubmit={onSubmit} noValidate>
        <FormField id="fullName" label={auth('fullName')} error={error ?? undefined}>
          <Input
            id="fullName"
            type="text"
            autoComplete="name"
            required
            maxLength={120}
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
              setError(null);
            }}
          />
        </FormField>
        <FormField id="profile-email" label={t('email')}>
          <Input id="profile-email" type="email" value={session.user?.email ?? ''} disabled readOnly />
        </FormField>
      </form>
    </SectionCard>
  );
}
