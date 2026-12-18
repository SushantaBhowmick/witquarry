'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import type { PublicUser } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
    <Card id="profile">
      <h2 className="font-serif text-2xl">{t('profileTitle')}</h2>
      <p className="mt-1 text-sm text-muted">{t('profileSubtitle')}</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        <FormField id="fullName" label={auth('fullName')} error={error ?? undefined}>
          <Input
            id="fullName"
            type="text"
            autoComplete="name"
            required
            maxLength={120}
            value={fullName}
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              setFullName(event.target.value);
              setError(null);
            }}
          />
        </FormField>
        <Button type="submit" loading={pending} disabled={unchanged}>
          {t('saveName')}
        </Button>
      </form>
    </Card>
  );
}
