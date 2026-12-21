import { Suspense } from 'react';
import { MfaEnrollForm } from '@/features/auth/mfa-forms';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Set up authenticator MFA');

export default function MfaEnrollPage() {
  return (
    <Suspense>
      <MfaEnrollForm />
    </Suspense>
  );
}
