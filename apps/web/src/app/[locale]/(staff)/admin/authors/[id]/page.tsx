import { setRequestLocale } from 'next-intl/server';
import { AuthorDetail } from '@/features/admin/author-detail';

export const instant = false;

export default async function AdminAuthorPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <AuthorDetail id={id} />;
}
