import { Suspense } from 'react';
import { MfaRecoveryForm } from '@/features/auth/mfa-forms';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Recovery code');

export default function MfaRecoveryPage() {
  return (
    <Suspense>
      <MfaRecoveryForm />
    </Suspense>
  );
}
