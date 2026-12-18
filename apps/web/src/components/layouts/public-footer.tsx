import { getTranslations } from 'next-intl/server';
import { Container } from '@/components/ui/container';

export async function PublicFooter() {
  const t = await getTranslations('home');
  const brand = await getTranslations('common');

  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <Container className="flex flex-col gap-3 py-10 text-sm text-muted md:flex-row md:items-center md:justify-between">
        <p>
          <span className="font-serif text-base text-foreground">
            {brand('brand')}
          </span>
          <span className="mx-2">·</span>
          {t('footerAbout')}
        </p>
        <p>
          {t('footerPrivacy')} · {t('footerTerms')}
        </p>
      </Container>
    </footer>
  );
}
