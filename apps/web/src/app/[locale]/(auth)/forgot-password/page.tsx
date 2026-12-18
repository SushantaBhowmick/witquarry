import { GuestOnly } from '@/components/shared/guest-only';
import { ForgotPasswordForm } from '@/features/auth/token-form';

export const instant = false;

export default function ForgotPasswordPage() {
  return (
    <GuestOnly>
      <ForgotPasswordForm />
    </GuestOnly>
  );
}
