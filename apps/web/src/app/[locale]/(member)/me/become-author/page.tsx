import { setRequestLocale } from 'next-intl/server';
import { BecomeAuthor } from '@/features/authors/become-author';

export const instant = false;

export default async function BecomeAuthorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <BecomeAuthor />;
}
