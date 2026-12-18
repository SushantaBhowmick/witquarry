import { Suspense } from 'react';
import { LoginForm } from '@/features/auth/login-form';

export const instant = false;

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
