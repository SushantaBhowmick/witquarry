import { Suspense } from 'react';
import { GuestOnly } from '@/components/shared/guest-only';
import { LoginForm } from '@/features/auth/login-form';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Sign in');

export default function LoginPage() {
  return (
    <GuestOnly>
      <Suspense>
        <LoginForm />
      </Suspense>
    </GuestOnly>
  );
}
