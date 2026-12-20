import { Suspense } from 'react';
import { MfaEnrollForm } from '@/features/auth/mfa-forms';

export const instant = false;

export default function MfaEnrollPage() {
  return (
    <Suspense>
      <MfaEnrollForm />
    </Suspense>
  );
}
