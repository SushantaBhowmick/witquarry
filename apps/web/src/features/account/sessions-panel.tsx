'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth/provider';
import type { SessionRow } from '@/lib/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { useApiErrorMessage } from '@/features/auth/use-api-error';

export function SessionsPanel() {
  const t = useTranslations('account');
  const common = useTranslations('common');
  const locale = useLocale();
  const auth = useAuth();
  const messageFor = useApiErrorMessage();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);

  async function load() {
    try {
      const result = await auth.listSessions();
      setSessions(result.sessions);
    } catch (error) {
      toast.error(messageFor(error));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const format = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));

  return (
    <div>
      <PageHeader title={t('sessionsTitle')} description={t('sessionsSubtitle')} />
      <div className="mb-4">
        <Button variant="danger" onClick={() => setLogoutAllOpen(true)}>
          {t('logoutAll')}
        </Button>
      </div>
      {sessions.length === 0 ? (
        <EmptyState title={t('noSessions')} />
      ) : (
        <div className="space-y-3">
          {sessions.map((session) => (
            <Card key={session.id} className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-medium">
                  {session.deviceLabel || t('device')}
                  {session.current ? (
                    <span className="ml-2 text-sm text-primary">
                      ({t('currentSession')})
                    </span>
                  ) : null}
                </p>
                <p className="text-sm text-muted">
                  {t('lastActive')}: {format(session.lastActivityAt)}
                </p>
                <p className="text-sm text-muted">
                  {t('expires')}: {format(session.absoluteExpiresAt)}
                </p>
              </div>
              {!session.current ? (
                <Button variant="secondary" onClick={() => setRevokeId(session.id)}>
                  {t('revoke')}
                </Button>
              ) : null}
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={revokeId !== null}
        onOpenChange={(open) => !open && setRevokeId(null)}
        title={t('revokeConfirm')}
        confirmLabel={t('revoke')}
        cancelLabel={common('cancel')}
        danger
        onConfirm={() => {
          if (!revokeId) {
            return;
          }
          void auth
            .revokeSession(revokeId)
            .then(load)
            .catch((error) => toast.error(messageFor(error)));
        }}
      />

      <Dialog
        open={logoutAllOpen}
        onOpenChange={setLogoutAllOpen}
        title={t('logoutAllConfirm')}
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
