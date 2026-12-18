import { Suspense } from 'react';
import { GuestOnly } from '@/components/shared/guest-only';
import { LoginForm } from '@/features/auth/login-form';

export const instant = false;

export default function LoginPage() {
  return (
    <GuestOnly>
      <Suspense>
        <LoginForm />
      </Suspense>
    </GuestOnly>
  );
}
