'use client';

import { CircleAlert, KeyRound, MailQuestion } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { isPasswordStrong } from '@/lib/auth/password-policy';
import { markPendingEmailVerified } from '@/lib/auth/verified-email';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { AuthFooter, AuthHeading } from './auth-heading';
import { useApiErrorMessage } from './use-api-error';
import { NewPasswordField } from './password-field';
import { ResendVerification } from './resend-verification';

const REDIRECT_SECONDS = 4;

/** Survives remounts: the token is stripped from the URL on first read, so later mounts can't see it. */
let takenToken: { pathname: string; token: string } | null = null;

function takeTokenFromUrl(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const url = new URL(window.location.href);
  const token = url.searchParams.get('token');
  if (token) {
    takenToken = { pathname: url.pathname, token };
    url.searchParams.delete('token');
    window.history.replaceState({}, '', url.pathname + url.search);
    return token;
  }
  return takenToken?.pathname === url.pathname ? takenToken.token : null;
}

function forgetToken() {
  takenToken = null;
}

/** `undefined` until the URL has been read on the client. */
function useUrlToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is only readable after mount
    setToken(takeTokenFromUrl());
  }, []);
  return token;
}

/** One request per token, even when Strict Mode or a remount runs the effect twice. */
const verifications = new Map<string, Promise<void>>();

function verifyOnce(token: string): Promise<void> {
  let request = verifications.get(token);
  if (!request) {
    request = apiRequest('/auth/verify-email', {
      method: 'POST',
      body: { token },
      retry: false,
    }).then(() => undefined);
    verifications.set(token, request);
  }
  return request;
}

type VerifyOutcome = { status: 'success' } | { status: 'error'; message: string };

export function VerifyEmailForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const token = useUrlToken();
  const [outcome, setOutcome] = useState<VerifyOutcome | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }
    let active = true;
    verifyOnce(token)
      .then(() => {
        forgetToken();
        markPendingEmailVerified();
        if (active) {
          setOutcome({ status: 'success' });
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setOutcome({ status: 'error', message: messageFor(err) });
        }
      });
    return () => {
      active = false;
    };
  }, [token, messageFor]);

  if (outcome?.status === 'success') {
    return <VerifiedSuccess />;
  }

  if (outcome?.status === 'error' || token === null) {
    return (
      <div>
        <AuthHeading
          icon={<MailQuestion />}
          tone="error"
          title={t('verifyInvalidTitle')}
          subtitle={outcome?.status === 'error' ? outcome.message : t('verifyMissing')}
        />
        <p className="-mt-4 mb-6 text-sm text-muted">{t('verifyFailedHint')}</p>
        <ResendVerification />
        <AuthFooter>
          <Link href="/login" className="font-medium text-primary hover:underline">
            {t('loginLink')}
          </Link>
        </AuthFooter>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center py-10 text-center" aria-live="polite">
      <Spinner className="size-8 border-[3px] text-primary" label={t('verifyingTitle')} />
      <h1 className="mt-6 font-serif text-[1.75rem] leading-tight text-foreground">
        {t('verifyingTitle')}
      </h1>
      <p className="mt-2 text-muted">{t('verifyingBody')}</p>
    </div>
  );
}

function VerifiedSuccess() {
  const t = useTranslations('auth');
  const router = useRouter();
  const [seconds, setSeconds] = useState(REDIRECT_SECONDS);
  const destination = '/login?verified=1';

  useEffect(() => {
    if (seconds <= 0) {
      router.replace(destination);
      return;
    }
    const timer = setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds, router]);

  return (
    <div className="flex flex-col items-center text-center" role="status">
      <svg viewBox="0 0 72 72" className="animate-pop size-20" aria-hidden>
        <circle cx="36" cy="36" r="36" className="fill-success-soft" />
        <circle cx="36" cy="36" r="26" className="fill-success" />
        <path
          d="M24.5 36.5 32 44l15.5-15.5"
          pathLength={1}
          className="animate-draw"
          fill="none"
          stroke="#fff"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <h1 className="animate-rise-in mt-7 font-serif text-[2rem] leading-tight tracking-tight text-foreground [animation-delay:200ms]">
        {t('verifiedTitle')}
      </h1>
      <p className="animate-rise-in mt-2 max-w-sm text-[0.9375rem] text-muted [animation-delay:280ms]">
        {t('verifiedBody')}
      </p>
      <div className="animate-rise-in mt-8 w-full [animation-delay:360ms]">
        <Button asChild size="lg" className="w-full">
          <Link href={destination}>{t('verifiedContinue')}</Link>
        </Button>
        <p className="mt-3 text-sm text-muted" aria-live="off">
          {t('verifiedRedirect', { seconds: Math.max(seconds, 0) })}
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: { email },
        retry: false,
      });
      setAccepted(true);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  if (accepted) {
    return (
      <div className="animate-rise-in">
        <AuthHeading
          icon={<KeyRound />}
          title={t('forgotAcceptedTitle')}
          subtitle={t('forgotAccepted')}
        />
        <Button asChild variant="secondary" size="lg" className="w-full">
          <Link href="/login">{t('backToLogin')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading title={t('forgotTitle')} subtitle={t('forgotSubtitle')} />
      <form className="space-y-5" onSubmit={onSubmit}>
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
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" size="lg" className="w-full" loading={pending}>
          {t('forgotSubmit')}
        </Button>
      </form>
      <AuthFooter>
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('backToLogin')}
        </Link>
      </AuthFooter>
    </div>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations('auth');
  const messageFor = useApiErrorMessage();
  const router = useRouter();
  const token = useUrlToken();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!token || pending) {
      return;
    }
    if (!isPasswordStrong(password)) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: { token, password },
        retry: false,
      });
      forgetToken();
      setDone(true);
      setTimeout(() => router.replace('/login'), 1600);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  if (token === undefined) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="size-7 border-[3px] text-primary" />
      </div>
    );
  }

  if (token === null) {
    return (
      <div>
        <AuthHeading
          icon={<CircleAlert />}
          tone="error"
          title={t('verifyInvalidTitle')}
          subtitle={t('resetMissing')}
        />
        <Button asChild size="lg" className="w-full">
          <Link href="/forgot-password">{t('forgotSubmit')}</Link>
        </Button>
        <AuthFooter>
          <Link href="/login" className="font-medium text-primary hover:underline">
            {t('backToLogin')}
          </Link>
        </AuthFooter>
      </div>
    );
  }

  if (done) {
    return (
      <div className="animate-rise-in">
        <AuthHeading icon={<KeyRound />} tone="success" title={t('resetSuccess')} />
        <Button asChild size="lg" className="w-full">
          <Link href="/login">{t('backToLogin')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading title={t('resetTitle')} subtitle={t('resetSubtitle')} />
      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        <NewPasswordField value={password} onChange={setPassword} />
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Button type="submit" size="lg" className="w-full" loading={pending}>
          {t('resetSubmit')}
        </Button>
      </form>
      <AuthFooter>
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('backToLogin')}
        </Link>
      </AuthFooter>
    </div>
  );
}
