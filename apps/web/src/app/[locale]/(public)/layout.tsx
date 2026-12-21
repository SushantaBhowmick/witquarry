import { Suspense, type ReactNode } from 'react';
import { PublicFooter } from '@/components/layouts/public-footer';
import { PublicHeader } from '@/components/layouts/public-header';
import { PublicAnalyticsTracker } from '@/features/analytics/analytics-tracker';
import { getCategories } from '@/lib/public/api';

const HEADER_CATEGORIES = 7;

/** Only active categories with published writing, so navigation never leads to an empty page. */
async function HeaderWithCategories() {
  const categories = await getCategories().catch(() => []);
  return (
    <PublicHeader
      categories={categories
        .filter((category) => category.articleCount > 0)
        .slice(0, HEADER_CATEGORIES)
        .map(({ slug, name }) => ({ slug, name }))}
    />
  );
}

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<PublicHeader />}>
        <HeaderWithCategories />
      </Suspense>
      <main id="main" className="flex-1">
        {children}
      </main>
      <PublicFooter />
      <PublicAnalyticsTracker />
    </>
  );
}
