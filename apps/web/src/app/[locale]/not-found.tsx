import { getTranslations } from 'next-intl/server';
import { PublicFooter } from '@/components/layouts/public-footer';
import { PublicHeader } from '@/components/layouts/public-header';
import { NotFoundView } from '@/components/shared/not-found-view';

export async function generateMetadata() {
  const t = await getTranslations('notFound');
  return { title: t('metaTitle'), robots: { index: false } };
}

export default function LocaleNotFound() {
  return (
    <>
      <PublicHeader />
      <main id="main" className="flex flex-1 flex-col">
        <NotFoundView />
      </main>
      <PublicFooter />
    </>
  );
}
