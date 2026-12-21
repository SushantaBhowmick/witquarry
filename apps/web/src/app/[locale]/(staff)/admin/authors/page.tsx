import { setRequestLocale } from 'next-intl/server';
import { AuthorDirectory } from '@/features/admin/author-directory';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Authors');

export default async function AdminAuthorsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <AuthorDirectory />;
}
