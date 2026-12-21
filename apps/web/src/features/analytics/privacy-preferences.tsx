'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/provider';
import type { DiscoveryPreferences } from '@/lib/discovery/types';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  applyAnalyticsChoice,
  readAnalyticsConsent,
  subscribeAnalyticsConsent,
  syncAuthenticatedAnalyticsPreference,
  type AnalyticsConsentState,
} from './consent';

function useAnalyticsConsent(): AnalyticsConsentState {
  return useSyncExternalStore(
    subscribeAnalyticsConsent,
    readAnalyticsConsent,
    (): AnalyticsConsentState => 'denied',
  );
}

function PreferenceRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-6 rounded-md border border-border bg-surface-muted/50 px-4 py-3.5">
      <div className="min-w-0">
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-hint`} className="mt-0.5 text-[0.8125rem] leading-5 text-muted">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}

export function PrivacyPreferencesPanel({ authenticated }: { authenticated: boolean }) {
  const t = useTranslations('privacy');
  const consent = useAnalyticsConsent();
  const [pending, setPending] = useState(false);
  const enabled = consent === 'granted';

  async function onToggle(next: boolean) {
    setPending(true);
    try {
      await applyAnalyticsChoice(next ? 'granted' : 'denied', authenticated);
      toast.success(next ? t('analyticsOn') : t('analyticsOff'));
    } catch {
      toast.error(t('saveError'));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <PreferenceRow
        id="analytics-consent"
        label={t('analytics')}
        hint={t('analyticsHint')}
        checked={enabled}
        disabled={pending}
        onCheckedChange={(next) => void onToggle(next)}
      />
      <p className="text-[0.8125rem] leading-5 text-muted">{t('withdrawalNote')}</p>
    </div>
  );
}

export function AccountPrivacySettings() {
  const t = useTranslations('privacy');
  const session = useAuth();
  const [history, setHistory] = useState<DiscoveryPreferences | null>(null);

  useEffect(() => {
    if (session.status !== 'authenticated') return;
    void syncAuthenticatedAnalyticsPreference().catch(() => undefined);
    void apiRequest<DiscoveryPreferences>('/me/preferences')
      .then(setHistory)
      .catch(() => setHistory(null));
  }, [session.status]);

  return (
    <SectionCard title={t('title')} description={t('subtitle')}>
      <div className="space-y-5">
        <PrivacyPreferencesPanel authenticated />
        <div className="rounded-md border border-border px-4 py-3.5">
          <p className="text-sm font-medium text-foreground">{t('history')}</p>
          <p className="mt-0.5 text-[0.8125rem] leading-5 text-muted">{t('historyHint')}</p>
          <p className="mt-2 text-sm text-foreground">
            {history?.readingHistoryEnabled ? t('historyOn') : t('historyOff')}
          </p>
          <Button asChild variant="secondary" size="sm" className="mt-3">
            <Link href="/me/history">{t('historyManage')}</Link>
          </Button>
        </div>
        <div className="rounded-md border border-border px-4 py-3.5">
          <p className="text-sm font-medium text-foreground">{t('personalization')}</p>
          <p className="mt-0.5 text-[0.8125rem] leading-5 text-muted">{t('personalizationHint')}</p>
          <Button asChild variant="secondary" size="sm" className="mt-3">
            <a href="#interests">{t('personalizationManage')}</a>
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}

export function PrivacyPreferencesAction({
  className,
  label,
}: {
  className?: string;
  label?: string;
}) {
  const t = useTranslations('privacy');
  const common = useTranslations('common');
  const session = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className={className ?? 'text-muted no-underline hover:text-foreground'} onClick={() => setOpen(true)}>
        {label ?? t('footerLink')}
      </button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('dialogTitle')}
        description={t('dialogDescription')}
        cancelLabel={common('close')}
        size="lg"
      >
        <div className="mt-5">
          <PrivacyPreferencesPanel authenticated={session.status === 'authenticated'} />
        </div>
      </Dialog>
    </>
  );
}

export function FooterPrivacyPreferences() {
  return <PrivacyPreferencesAction />;
}
