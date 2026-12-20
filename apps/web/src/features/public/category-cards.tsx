import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { PublicCategory } from '@/lib/public/types';
import { Badge } from '@/components/ui/badge';

/** Category discovery as visual cards rather than a plain text list. */
export async function CategoryCardGrid({ categories }: { categories: PublicCategory[] }) {
  const t = await getTranslations('public');
  return (
    <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {categories.map((category) => {
        const quiet = category.articleCount === 0;
        return (
          <li key={category.slug}>
            <Link
              href={`/categories/${category.slug}`}
              className="group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-xs no-underline transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {category.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- media is served by the API; the image optimizer would cache it beyond a change
                <img
                  src={category.image.url}
                  alt=""
                  width={category.image.width}
                  height={category.image.height}
                  loading="lazy"
                  decoding="async"
                  className="aspect-[16/10] w-full bg-surface-muted object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              ) : (
                <div
                  aria-hidden
                  className="aspect-[16/10] w-full bg-gradient-to-br from-primary-soft to-surface-muted"
                />
              )}
              <span className="flex flex-1 flex-col p-5">
                <span className="flex items-start justify-between gap-3">
                  <span
                    className={`font-serif text-[1.375rem] leading-snug tracking-tight group-hover:text-primary ${quiet ? 'text-muted' : 'text-foreground'}`}
                  >
                    {category.name}
                  </span>
                  <Badge tone={category.articleCount > 0 ? 'primary' : 'neutral'} className="shrink-0">
                    {t('articleCount', { count: category.articleCount })}
                  </Badge>
                </span>
                {category.description ? (
                  <span className="mt-2 line-clamp-3 text-[0.9375rem] leading-7 text-muted">{category.description}</span>
                ) : (
                  <span className="mt-2 text-[0.875rem] text-subtle">{t('categoryBrowse')}</span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}