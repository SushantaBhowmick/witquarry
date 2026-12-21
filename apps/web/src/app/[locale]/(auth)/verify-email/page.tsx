import { VerifyEmailForm } from '@/features/auth/token-form';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Verify your email');

export default function VerifyEmailPage() {
  return <VerifyEmailForm />;
}
