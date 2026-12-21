import { setRequestLocale } from 'next-intl/server';
import { BecomeAuthor } from '@/features/authors/become-author';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Write for Witquarry');

export default async function BecomeAuthorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <BecomeAuthor />;
}
