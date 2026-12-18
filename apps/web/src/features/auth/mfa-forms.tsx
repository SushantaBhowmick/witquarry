'use client';

import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/provider';
import type { PublicUser } from '@/lib/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useApiErrorMessage } from './use-api-error';

export function MfaVerifyForm() {
  const t = useTranslations('auth');
  const auth = useAuth();
  const router = useRouter();
  const messageFor = useApiErrorMessage();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !auth.challengeId) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest<{ status: string; user: PublicUser }>('/auth/mfa/verify', {
        method: 'POST',
        body: { challengeId: auth.challengeId, code },
        retry: false,
      });
      auth.clearChallenge();
      await auth.refresh();
      router.replace('/me');
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('mfaVerifyTitle')}</h1>
      <p className="mt-2 text-muted">{t('mfaVerifySubtitle')}</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit}>
        <FormField id="code" label={t('mfaCode')}>
          <Input
            id="code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </FormField>
        {error ? (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={pending}>
          {t('mfaVerifySubmit')}
        </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link href="/mfa/recovery" className="text-primary">
          {t('mfaRecoveryLink')}
        </Link>
      </p>
    </Card>
  );
}

export function MfaRecoveryForm() {
  const t = useTranslations('auth');
  const auth = useAuth();
  const router = useRouter();
  const messageFor = useApiErrorMessage();
  const [recoveryCode, setRecoveryCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !auth.challengeId) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/mfa/recover', {
        method: 'POST',
        body: { challengeId: auth.challengeId, recoveryCode },
        retry: false,
      });
      auth.clearChallenge();
      await auth.refresh();
      router.replace('/me');
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('mfaRecoveryTitle')}</h1>
      <p className="mt-2 text-muted">{t('mfaRecoverySubtitle')}</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit}>
        <FormField id="recovery" label={t('mfaRecoveryCode')}>
          <Input
            id="recovery"
            required
            value={recoveryCode}
            onChange={(event) => setRecoveryCode(event.target.value)}
          />
        </FormField>
        {error ? (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={pending}>
          {t('mfaRecoverySubmit')}
        </Button>
      </form>
    </Card>
  );
}

export function MfaEnrollForm() {
  const t = useTranslations('auth');
  const auth = useAuth();
  const router = useRouter();
  const messageFor = useApiErrorMessage();
  const [otpauthUrl, setOtpauthUrl] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function start() {
    setPending(true);
    setError(null);
    try {
      const result = await apiRequest<{
        challengeId: string;
        otpauthUrl: string;
      }>('/auth/mfa/enroll', {
        method: 'POST',
        body: {},
        csrf: true,
      });
      setChallengeId(result.challengeId);
      setOtpauthUrl(result.otpauthUrl);
      const parsed = new URL(result.otpauthUrl);
      setSecret(parsed.searchParams.get('secret'));
      setQr(await QRCode.toDataURL(result.otpauthUrl, { margin: 1, width: 220 }));
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!challengeId || pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await apiRequest<{ recoveryCodes: string[] }>(
        '/auth/mfa/confirm',
        {
          method: 'POST',
          body: { challengeId, code },
          csrf: true,
        },
      );
      setRecoveryCodes(result.recoveryCodes);
      await auth.refresh();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    if (!otpauthUrl && !recoveryCodes) {
      void start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (recoveryCodes) {
    return (
      <Card>
        <h1 className="font-serif text-3xl">{t('mfaRecoveryCodesTitle')}</h1>
        <p className="mt-2 text-muted">{t('mfaRecoveryCodesBody')}</p>
        <ul className="mt-6 space-y-2 font-mono text-sm">
          {recoveryCodes.map((item) => (
            <li key={item} className="rounded-md bg-canvas px-3 py-2">
              {item}
            </li>
          ))}
        </ul>
        <Button className="mt-6 w-full" onClick={() => router.replace('/me')}>
          {t('mfaVerifySubmit')}
        </Button>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="font-serif text-3xl">{t('mfaEnrollTitle')}</h1>
      <p className="mt-2 text-muted">{t('mfaEnrollSubtitle')}</p>
      {qr ? (
        // Locally generated data URL only.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={qr}
          alt=""
          className="mx-auto mt-6 rounded-md border border-border"
          width={220}
          height={220}
        />
      ) : null}
      {secret ? (
        <p className="mt-4 break-all text-center text-sm text-muted">
          {t('mfaEnrollManual')}: <span className="font-mono">{secret}</span>
        </p>
      ) : null}
      <form className="mt-6 space-y-4" onSubmit={confirm}>
        <FormField id="code" label={t('mfaCode')}>
          <Input
            id="code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </FormField>
        {error ? (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={pending}>
          {t('mfaEnrollConfirm')}
        </Button>
      </form>
    </Card>
  );
}
