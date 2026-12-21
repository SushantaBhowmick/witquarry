import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { FooterPrivacyPreferences } from '@/features/analytics/privacy-preferences';
import { FooterAccountLinks } from '@/features/public/footer-account-links';
import { Container } from '@/components/ui/container';

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="text-muted no-underline hover:text-foreground">
      {children}
    </Link>
  );
}

export async function PublicFooter() {
  const t = await getTranslations('public');
  const brand = await getTranslations('common');

  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <Container className="grid gap-10 py-12 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="max-w-sm">
          <p className="font-serif text-[1.375rem] text-foreground">{brand('brand')}</p>
          <p className="mt-3 leading-6 text-muted">{t('footerAbout')}</p>
        </div>
        <nav aria-labelledby="footer-read">
          <p id="footer-read" className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
            {t('footerRead')}
          </p>
          <ul className="mt-4 space-y-2.5">
            <li>
              <FooterLink href="/articles">{t('discover')}</FooterLink>
            </li>
            <li>
              <FooterLink href="/categories">{t('categories')}</FooterLink>
            </li>
            <li>
              <FooterLink href="/authors">{t('authors')}</FooterLink>
            </li>
            <li>
              <FooterLink href="/search">{t('search')}</FooterLink>
            </li>
            <li>
              <FooterPrivacyPreferences />
            </li>
          </ul>
        </nav>
        <nav aria-labelledby="footer-join">
          <p id="footer-join" className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
            {t('footerJoin')}
          </p>
          <FooterAccountLinks />
        </nav>
      </Container>
    </footer>
  );
}
