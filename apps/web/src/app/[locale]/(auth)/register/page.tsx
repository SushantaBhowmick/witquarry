import { GuestOnly } from '@/components/shared/guest-only';
import { RegisterForm } from '@/features/auth/register-form';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Create account');

export default function RegisterPage() {
  return (
    <GuestOnly>
      <RegisterForm />
    </GuestOnly>
  );
}
