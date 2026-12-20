'use client';

import { KeyRound, ShieldCheck, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { landingPath, splitLocalePath } from '@/lib/auth/landing';
import { withReturnTo } from '@/lib/auth/return-to';
import { useAuth } from '@/lib/auth/provider';
import type { PublicUser } from '@/lib/api/types';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { AuthFooter, AuthHeading } from './auth-heading';
import { useApiErrorMessage } from './use-api-error';

const CODE_INPUT_CLASS = 'h-12 text-center font-mono text-lg tracking-[0.4em]';

export function MfaVerifyForm() {
  const t = useTranslations('auth');
  const auth = useAuth();
  const router = useRouter();
  const locale = useLocale();
  const returnTo = useSearchParams().get('returnTo');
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
      const target = splitLocalePath(await landingPath(returnTo, locale));
      router.replace(target.pathname, { locale: target.locale });
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <AuthHeading icon={<ShieldCheck />} title={t('mfaVerifyTitle')} subtitle={t('mfaVerifySubtitle')} />
      <form className="space-y-5" onSubmit={onSubmit}>
        <FormField id="code" label={t('mfaCode')}>
          <Input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            className={CODE_INPUT_CLASS}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
          />
        </FormField>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" size="lg" className="w-full" loading={pending}>
          {t('mfaVerifySubmit')}
        </Button>
      </form>
      <AuthFooter>
        <Link href={withReturnTo('/mfa/recovery', returnTo)} className="font-medium text-primary hover:underline">
          {t('mfaRecoveryLink')}
        </Link>
      </AuthFooter>
    </div>
  );
}

export function MfaRecoveryForm() {
  const t = useTranslations('auth');
  const auth = useAuth();
  const router = useRouter();
  const locale = useLocale();
  const returnTo = useSearchParams().get('returnTo');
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
      const target = splitLocalePath(await landingPath(returnTo, locale));
      router.replace(target.pathname, { locale: target.locale });
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <AuthHeading icon={<KeyRound />} title={t('mfaRecoveryTitle')} subtitle={t('mfaRecoverySubtitle')} />
      <form className="space-y-5" onSubmit={onSubmit}>
        <FormField id="recovery" label={t('mfaRecoveryCode')}>
          <Input
            id="recovery"
            required
            autoComplete="off"
            spellCheck={false}
            className="font-mono tracking-wider"
            value={recoveryCode}
            onChange={(event) => setRecoveryCode(event.target.value)}
          />
        </FormField>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" size="lg" className="w-full" loading={pending}>
          {t('mfaRecoverySubmit')}
        </Button>
      </form>
      <AuthFooter>
        <Link href={withReturnTo('/mfa/verify', returnTo)} className="font-medium text-primary hover:underline">
          {t('mfaVerifyTitle')}
        </Link>
      </AuthFooter>
    </div>
  );
}

export function MfaEnrollForm() {
  const t = useTranslations('auth');
  const auth = useAuth();
  const router = useRouter();
  const locale = useLocale();
  const returnTo = useSearchParams().get('returnTo');
  const messageFor = useApiErrorMessage();
  const [leaving, setLeaving] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(true);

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
    let active = true;
    apiRequest<{ challengeId: string; otpauthUrl: string }>('/auth/mfa/enroll', {
      method: 'POST',
      body: {},
      csrf: true,
    })
      .then(async (result) => {
        const image = await QRCode.toDataURL(result.otpauthUrl, { margin: 1, width: 200 });
        if (!active) {
          return;
        }
        setChallengeId(result.challengeId);
        setSecret(new URL(result.otpauthUrl).searchParams.get('secret'));
        setQr(image);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(messageFor(err));
        }
      })
      .finally(() => {
        if (active) {
          setPending(false);
        }
      });
    return () => {
      active = false;
    };
  }, [messageFor]);

  if (recoveryCodes) {
    return (
      <div className="animate-rise-in">
        <AuthHeading
          icon={<ShieldCheck />}
          tone="success"
          title={t('mfaRecoveryCodesTitle')}
          subtitle={t('mfaRecoveryCodesBody')}
        />
        <ul className="grid grid-cols-2 gap-2 rounded-md border border-border bg-surface-muted/60 p-3 font-mono text-sm">
          {recoveryCodes.map((item) => (
            <li key={item} className="rounded-sm bg-surface px-3 py-2 text-center tracking-wider shadow-xs">
              {item}
            </li>
          ))}
        </ul>
        <Button
          size="lg"
          className="mt-6 w-full"
          loading={leaving}
          onClick={async () => {
            setLeaving(true);
            const target = splitLocalePath(await landingPath(returnTo, locale));
            router.replace(target.pathname, { locale: target.locale });
          }}
        >
          {t('mfaRecoveryDone')}
        </Button>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading icon={<Smartphone />} title={t('mfaEnrollTitle')} subtitle={t('mfaEnrollSubtitle')} />
      <ol className="space-y-6">
        <li>
          <p className="mb-3 flex items-center gap-2.5 text-sm font-medium text-foreground">
            <StepNumber value={1} />
            {t('mfaEnrollStepScan')}
          </p>
          <div className="flex flex-col items-center gap-3 rounded-md border border-border bg-surface-muted/50 p-4">
            {qr ? (
              // Locally generated data URL only.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="" className="rounded-sm bg-white p-2 shadow-xs" width={200} height={200} />
            ) : (
              <div className="grid size-[200px] place-items-center">
                <Spinner className="size-6 text-primary" />
              </div>
            )}
            {secret ? (
              <p className="text-center text-xs text-muted">
                {t('mfaEnrollManual')}
                <span className="mt-1 block font-mono text-sm tracking-wider break-all text-foreground select-all">
                  {secret}
                </span>
              </p>
            ) : null}
          </div>
        </li>
        <li>
          <p className="mb-3 flex items-center gap-2.5 text-sm font-medium text-foreground">
            <StepNumber value={2} />
            {t('mfaEnrollStepCode')}
          </p>
          <form className="space-y-5" onSubmit={confirm}>
            <FormField id="code" label={t('mfaCode')}>
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                className={CODE_INPUT_CLASS}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
              />
            </FormField>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <Button type="submit" size="lg" className="w-full" loading={pending} disabled={!challengeId}>
              {t('mfaEnrollConfirm')}
            </Button>
          </form>
        </li>
      </ol>
    </div>
  );
}

function StepNumber({ value }: { value: number }) {
  return (
    <span
      aria-hidden
      className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
    >
      {value}
    </span>
  );
}
