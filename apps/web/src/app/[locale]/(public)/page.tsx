import { BookOpen, PenLine, type LucideIcon } from 'lucide-react';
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
  const auth = await getTranslations('auth');

  return (
    <Container className="py-14 md:py-24">
      <section className="max-w-3xl">
        <p className="eyebrow">{auth('brandEyebrow')}</p>
        <h1 className="mt-4 font-serif text-[3rem] leading-[1.05] tracking-tight text-foreground md:text-[4.25rem]">
          {t('title')}
        </h1>
        <p className="mt-5 max-w-2xl font-serif text-[1.375rem] leading-snug text-foreground/75 md:text-[1.75rem]">
          {t('tagline')}
        </p>
        <p className="mt-6 max-w-2xl text-[1.0625rem] leading-8 text-muted">{t('intro')}</p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/register">{t('ctaRegister')}</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/login">{t('ctaLogin')}</Link>
          </Button>
        </div>
      </section>

      <section className="mt-16 grid gap-px overflow-hidden rounded-lg border border-border bg-border md:mt-24 md:grid-cols-2">
        <ValueCard icon={BookOpen} title={t('readerValue').split('.')[0]} body={t('readerValue')} />
        <ValueCard icon={PenLine} title={t('creatorValue').split('—')[0]} body={t('creatorValue')} />
      </section>

      <section className="mt-16 md:mt-24">
        <div className="mb-5 flex items-end justify-between border-b border-border pb-4">
          <h2 className="font-serif text-[1.875rem] tracking-tight">{t('articlesHeading')}</h2>
        </div>
        <EmptyState icon={BookOpen} title={t('articlesEmpty')} />
      </section>
    </Container>
  );
}

function ValueCard({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="bg-surface p-6 md:p-8">
      <span
        aria-hidden
        className="mb-5 grid size-10 place-items-center rounded-md bg-primary-soft text-primary"
      >
        <Icon className="size-5" />
      </span>
      <h2 className="font-serif text-[1.5rem] leading-snug tracking-tight">{title}</h2>
      <p className="mt-3 text-muted">{body}</p>
    </div>
  );
}
