import { setRequestLocale } from 'next-intl/server';
import { CategoryManager } from '@/features/admin/category-manager';

export const instant = false;

export default async function AdminCategoriesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CategoryManager />;
}
