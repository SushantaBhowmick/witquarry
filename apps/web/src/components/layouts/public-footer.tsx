import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { SITE_TAGLINE } from '@/lib/site/brand';
import { FooterPrivacyPreferences } from '@/features/analytics/privacy-preferences';
import { FooterAccountLinks } from '@/features/public/footer-account-links';
import { Container } from '@/components/ui/container';

const footerLinkClass = 'text-muted no-underline hover:text-foreground focus-visible:text-foreground focus-visible:underline';

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={footerLinkClass}>
      {children}
    </Link>
  );
}

function FooterGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <nav aria-labelledby={id}>
      <p id={id} className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
        {title}
      </p>
      <ul className="mt-4 space-y-2.5">{children}</ul>
    </nav>
  );
}

export async function PublicFooter() {
  const t = await getTranslations('public');
  const brand = await getTranslations('common');

  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <Container className="grid gap-10 py-10 text-sm sm:grid-cols-2 lg:grid-cols-5">
        <div className="max-w-sm sm:col-span-2 lg:col-span-1">
          <p className="font-serif text-[1.375rem] text-foreground">{brand('brand')}</p>
          <p className="mt-3 leading-6 text-muted">{SITE_TAGLINE}</p>
          <p className="mt-2 leading-6 text-muted">{t('footerAbout')}</p>
        </div>
        <FooterGroup id="footer-explore" title={t('footerExplore')}>
          <li>
            <FooterLink href="/articles">{t('articles')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/categories">{t('categories')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/#topics">{t('topics')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/authors">{t('authors')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/search">{t('search')}</FooterLink>
          </li>
        </FooterGroup>
        <FooterGroup id="footer-brand" title={t('footerBrand')}>
          <li>
            <FooterLink href="/about">{t('about')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/write-for-us">{t('writeForUs')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/editorial-guidelines">{t('editorialGuidelines')}</FooterLink>
          </li>
        </FooterGroup>
        <FooterGroup id="footer-support" title={t('footerSupport')}>
          <li>
            <FooterLink href="/help">{t('help')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/contact">{t('contact')}</FooterLink>
          </li>
          <li>
            <FooterLink href="/community-guidelines">{t('communityGuidelines')}</FooterLink>
          </li>
        </FooterGroup>
        <div className="grid gap-10">
          <FooterGroup id="footer-legal" title={t('footerLegal')}>
            <li>
              <FooterLink href="/privacy">{t('privacy')}</FooterLink>
            </li>
            <li>
              <FooterLink href="/terms">{t('terms')}</FooterLink>
            </li>
            <li>
              <FooterLink href="/cookies">{t('cookies')}</FooterLink>
            </li>
            <li>
              <FooterLink href="/content-policy">{t('contentPolicy')}</FooterLink>
            </li>
            <li>
              <FooterPrivacyPreferences />
            </li>
          </FooterGroup>
          <nav aria-labelledby="footer-account">
            <p id="footer-account" className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">
              {t('footerAccount')}
            </p>
            <FooterAccountLinks />
          </nav>
        </div>
      </Container>
    </footer>
  );
}
