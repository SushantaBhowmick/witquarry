import { GuestOnly } from '@/components/shared/guest-only';
import { ResetPasswordForm } from '@/features/auth/token-form';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Choose a new password');

export default function ResetPasswordPage() {
  return (
    <GuestOnly>
      <ResetPasswordForm />
    </GuestOnly>
  );
}
