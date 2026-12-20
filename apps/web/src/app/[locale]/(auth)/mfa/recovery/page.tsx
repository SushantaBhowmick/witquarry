import { Suspense } from 'react';
import { MfaRecoveryForm } from '@/features/auth/mfa-forms';

export const instant = false;

export default function MfaRecoveryPage() {
  return (
    <Suspense>
      <MfaRecoveryForm />
    </Suspense>
  );
}
