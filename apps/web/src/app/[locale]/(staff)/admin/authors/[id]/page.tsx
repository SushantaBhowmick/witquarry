import { setRequestLocale } from 'next-intl/server';
import { AuthorDetail } from '@/features/admin/author-detail';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Author');

export default async function AdminAuthorPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <AuthorDetail id={id} />;
}
