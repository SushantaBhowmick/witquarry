import { setRequestLocale } from 'next-intl/server';
import { MyCommentsView } from '@/features/comments/my-comments';
import { privatePageMetadata } from '@/features/public/metadata';

export const instant = false;

export const metadata = privatePageMetadata('Your comments');

export default async function MyCommentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <MyCommentsView />;
}
