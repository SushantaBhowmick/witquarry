'use client';

import { LogOut, Monitor, MonitorSmartphone, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth/provider';
import type { SessionRow } from '@/lib/api/types';
import { describeDevice } from '@/lib/device-label';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiErrorMessage } from '@/features/auth/use-api-error';

export function SessionsPanel() {
  const t = useTranslations('account');
  const common = useTranslations('common');
  const format = useFormatter();
  const auth = useAuth();
  const messageFor = useApiErrorMessage();
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const { listSessions } = auth;

  useEffect(() => {
    let active = true;
    listSessions()
      .then((result) => {
        if (active) {
          setSessions(result.sessions);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setSessions([]);
          toast.error(messageFor(error));
        }
      });
    return () => {
      active = false;
    };
  }, [listSessions, messageFor]);

  async function reload() {
    try {
      const result = await listSessions();
      setSessions(result.sessions);
    } catch (error) {
      toast.error(messageFor(error));
    }
  }

  const when = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });

  const deviceName = (raw: string) => {
    const device = describeDevice(raw);
    return device.browser && device.os
      ? t('deviceSummary', { browser: device.browser, os: device.os })
      : device.browser || device.os || t('device');
  };

  const ordered = sessions
    ? [...sessions].sort((a, b) => Number(b.current) - Number(a.current))
    : null;
  const revoking = sessions?.find((session) => session.id === revokeId);

  return (
    <div>
      <PageHeader
        title={t('sessionsTitle')}
        description={t('sessionsSubtitle')}
        actions={
          <Button variant="danger-outline" size="sm" onClick={() => setLogoutAllOpen(true)}>
            <LogOut aria-hidden />
            {t('logoutAll')}
          </Button>
        }
      />

      {ordered === null ? (
        <div className="space-y-3" aria-busy>
          <Skeleton className="h-[88px] w-full" />
          <Skeleton className="h-[88px] w-full" />
        </div>
      ) : ordered.length === 0 ? (
        <EmptyState icon={MonitorSmartphone} title={t('noSessions')} />
      ) : (
        <ul className="overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
          {ordered.map((session) => {
            const raw = session.deviceLabel ?? '';
            const label = deviceName(raw);
            const Icon = describeDevice(raw).mobile ? Smartphone : Monitor;
            return (
              <li
                key={session.id}
                className={cn(
                  'flex flex-col gap-4 border-b border-border px-5 py-4 last:border-b-0 sm:flex-row sm:items-center md:px-6',
                  session.current && 'bg-primary-softer',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-md',
                    session.current ? 'bg-primary text-white' : 'bg-surface-muted text-muted',
                  )}
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                    <span className="truncate" title={raw || undefined}>
                      {label}
                    </span>
                    {session.current ? (
                      <Badge tone="primary" dot>
                        {t('currentSession')}
                      </Badge>
                    ) : null}
                    {session.mfaVerified ? <Badge tone="success">{t('sessionMfa')}</Badge> : null}
                  </p>
                  <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-[0.8125rem] text-muted">
                    <div className="flex gap-1">
                      <dt>{t('lastActive')}:</dt>
                      <dd className="text-foreground/80">{when(session.lastActivityAt)}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt>{t('sessionStarted')}:</dt>
                      <dd className="text-foreground/80">{when(session.createdAt)}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt>{t('expires')}:</dt>
                      <dd className="text-foreground/80">{when(session.absoluteExpiresAt)}</dd>
                    </div>
                  </dl>
                </div>
                {!session.current ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="self-start sm:self-center"
                    onClick={() => setRevokeId(session.id)}
                  >
                    {t('revoke')}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={revokeId !== null}
        onOpenChange={(open) => !open && setRevokeId(null)}
        title={t('revokeConfirm')}
        description={
          revoking ? t('revokeConfirmBody', { device: deviceName(revoking.deviceLabel ?? '') }) : undefined
        }
        confirmLabel={t('revoke')}
        cancelLabel={common('cancel')}
        danger
        onConfirm={() => {
          if (!revokeId) {
            return;
          }
          void auth
            .revokeSession(revokeId)
            .then(reload)
            .catch((error) => toast.error(messageFor(error)));
        }}
      />

      <Dialog
        open={logoutAllOpen}
        onOpenChange={setLogoutAllOpen}
        title={t('logoutAllConfirm')}
        description={t('logoutAllConfirmBody')}
        confirmLabel={t('logoutAll')}
        cancelLabel={common('cancel')}
        danger
        onConfirm={() => {
          void auth.logoutAll().catch((error) => toast.error(messageFor(error)));
        }}
      />
    </div>
  );
}
