import { setRequestLocale } from 'next-intl/server';
import { AuthorDirectory } from '@/features/admin/author-directory';

export const instant = false;

export default async function AdminAuthorsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AuthorDirectory />;
}
