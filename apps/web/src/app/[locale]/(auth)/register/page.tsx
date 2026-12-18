import { GuestOnly } from '@/components/shared/guest-only';
import { RegisterForm } from '@/features/auth/register-form';

export const instant = false;

export default function RegisterPage() {
  return (
    <GuestOnly>
      <RegisterForm />
    </GuestOnly>
  );
}
