import { GuestOnly } from '@/components/shared/guest-only';
import { ForgotPasswordForm } from '@/features/auth/token-form';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Reset your password');

export default function ForgotPasswordPage() {
  return (
    <GuestOnly>
      <ForgotPasswordForm />
    </GuestOnly>
  );
}
