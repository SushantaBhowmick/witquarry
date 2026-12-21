import { setRequestLocale } from 'next-intl/server';
import { EditorialReview } from '@/features/admin/editorial-review';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Editorial review');

export default async function AdminSubmissionPage({
  params,
}: {
  params: Promise<{ locale: string; submissionId: string }>;
}) {
  const { locale, submissionId } = await params;
  setRequestLocale(locale);
  return <EditorialReview submissionId={submissionId} />;
}
