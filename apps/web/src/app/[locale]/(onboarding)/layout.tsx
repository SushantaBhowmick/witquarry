'use client';

import type { ReactNode } from 'react';
import { PublicHeader } from '@/components/layouts/public-header';
import { RequireAuth } from '@/components/shared/require-auth';

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <PublicHeader />
      <main id="main">{children}</main>
    </RequireAuth>
  );
}
