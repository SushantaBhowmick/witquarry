import { GuestOnly } from '@/components/shared/guest-only';
import { ResetPasswordForm } from '@/features/auth/token-form';

export const instant = false;

export default function ResetPasswordPage() {
  return (
    <GuestOnly>
      <ResetPasswordForm />
    </GuestOnly>
  );
}
