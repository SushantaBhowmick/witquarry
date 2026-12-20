import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import type { PageMeta } from '@/lib/api/types';
import { absoluteUrl, jsonLd } from '@/lib/site/site';
import { cn } from '@/lib/utils';

export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data) }} />;
}

export function PageIntro({
  eyebrow,
  title,
  description,
  aside,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-8 border-b border-border pb-10 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="mt-3 font-serif text-[2.5rem] leading-[1.08] tracking-tight text-foreground md:text-[3.25rem]">
          {title}
        </h1>
        {description ? <p className="mt-4 text-[1.0625rem] leading-8 text-muted">{description}</p> : null}
        {children}
      </div>
      {aside}
    </header>
  );
}

export function SectionHeading({ title, action, id }: { title: string; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 border-b border-foreground/80 pb-3">
      <h2 id={id} className="font-serif text-[1.625rem] leading-tight tracking-tight text-foreground">
        {title}
      </h2>
      {action}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm font-medium text-primary no-underline hover:underline">
      {children}
      <ChevronRight aria-hidden className="size-4" />
    </Link>
  );
}

export type Crumb = { name: string; href: string };

/** Visible trail plus matching BreadcrumbList structured data. */
export async function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  const t = await getTranslations('public');
  const trail = [{ name: t('home'), href: '/' }, ...items];
  return (
    <>
      <nav aria-label={t('breadcrumb')} className={cn('text-[0.8125rem] text-muted', className)}>
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {trail.map((item, index) => (
            <li key={item.href} className="flex min-w-0 items-center gap-2">
              {index > 0 ? <span aria-hidden className="text-subtle">/</span> : null}
              {index === trail.length - 1 ? (
                <span aria-current="page" className="truncate text-foreground">
                  {item.name}
                </span>
              ) : (
                <Link href={item.href} className="no-underline hover:text-foreground">
                  {item.name}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: trail.map((item, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: item.name,
            item: absoluteUrl(`/en${item.href === '/' ? '' : item.href}`),
          })),
        }}
      />
    </>
  );
}

export function totalPages(meta: PageMeta): number {
  return Math.max(1, Math.ceil(meta.total / Math.max(1, meta.pageSize)));
}

export async function Pagination({
  meta,
  pathname,
  query = {},
}: {
  meta: PageMeta;
  pathname: string;
  query?: Record<string, string>;
}) {
  const pages = totalPages(meta);
  if (pages <= 1) return null;
  const t = await getTranslations('public');
  const href = (page: number) => ({ pathname, query: page > 1 ? { ...query, page: String(page) } : query });
  const linkClass =
    'inline-flex h-10 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground no-underline hover:bg-surface-muted';
  return (
    <nav aria-label={t('pagination')} className="mt-10 flex items-center justify-between gap-4 border-t border-border pt-6">
      {meta.page > 1 ? (
        <Link href={href(meta.page - 1)} rel="prev" className={linkClass}>
          <ChevronLeft aria-hidden className="size-4" />
          {t('previous')}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-sm text-muted">{t('pageOf', { page: meta.page, pages })}</p>
      {meta.page < pages ? (
        <Link href={href(meta.page + 1)} rel="next" className={linkClass}>
          {t('next')}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
