import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { EmptyState } from '@/components/ui/empty-state';

export const instant = false;

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');

  return (
    <Container className="py-14 md:py-20">
      <section className="max-w-3xl">
        <p className="font-serif text-5xl tracking-tight text-foreground md:text-6xl">
          {t('title')}
        </p>
        <p className="mt-4 max-w-2xl text-xl text-muted md:text-2xl">
          {t('tagline')}
        </p>
        <p className="mt-6 max-w-2xl text-base leading-7 text-foreground">
          {t('intro')}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/register">{t('ctaRegister')}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/login">{t('ctaLogin')}</Link>
          </Button>
        </div>
      </section>

      <section className="mt-16 grid gap-8 md:grid-cols-2">
        <div className="rounded-[12px] border border-border bg-surface p-6">
          <h2 className="font-serif text-2xl">{t('readerValue').split('.')[0]}</h2>
          <p className="mt-3 text-muted">{t('readerValue')}</p>
        </div>
        <div className="rounded-[12px] border border-border bg-surface p-6">
          <h2 className="font-serif text-2xl">{t('creatorValue').split('—')[0]}</h2>
          <p className="mt-3 text-muted">{t('creatorValue')}</p>
        </div>
      </section>

      <section className="mt-16">
        <h2 className="mb-4 font-serif text-3xl">{t('articlesHeading')}</h2>
        <EmptyState title={t('articlesEmpty')} />
      </section>
    </Container>
  );
}
