'use client';

import { ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AppShell } from '@/components/layouts/app-shell';
import { PublicHeader } from '@/components/layouts/public-header';
import { RequireAuth } from '@/components/shared/require-auth';

export default function StaffLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');

  return (
    <RequireAuth staff>
      <PublicHeader />
      <main id="main">
        <AppShell
          title={t('admin')}
          links={[{ href: '/admin', label: t('admin'), icon: ShieldCheck }]}
        >
          {children}
        </AppShell>
      </main>
    </RequireAuth>
  );
}
