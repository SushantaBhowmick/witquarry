import { Suspense } from 'react';
import { MfaVerifyForm } from '@/features/auth/mfa-forms';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Confirm it is you');

export default function MfaVerifyPage() {
  return (
    <Suspense>
      <MfaVerifyForm />
    </Suspense>
  );
}
