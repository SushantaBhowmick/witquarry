import { Suspense } from 'react';
import { MfaVerifyForm } from '@/features/auth/mfa-forms';

export const instant = false;

export default function MfaVerifyPage() {
  return (
    <Suspense>
      <MfaVerifyForm />
    </Suspense>
  );
}
