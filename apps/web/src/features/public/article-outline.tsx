'use client';

import { ListTree } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import type { OutlineEntry } from '@/features/articles/article-renderer';
import { cn } from '@/lib/utils';

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollToSection(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });
  if (typeof history !== 'undefined' && history.replaceState) {
    history.replaceState(null, '', `#${id}`);
  }
}

function OutlineNav({
  outline,
  title,
  className,
  compact,
}: {
  outline: OutlineEntry[];
  title: string;
  className?: string;
  /** Mobile summary block uses tighter padding. */
  compact?: boolean;
}) {
  const items = outline.filter((entry) => entry.level <= 3);
  const [active, setActive] = useState(items[0]?.id ?? '');

  useEffect(() => {
    if (items.length === 0) return;
    const headings = items.map((entry) => document.getElementById(entry.id)).filter(Boolean) as HTMLElement[];
    if (headings.length === 0) return;

    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          visible.set(record.target.id, record.intersectionRatio);
        }
        const best = [...visible.entries()].sort((a, b) => b[1] - a[1])[0];
        if (best?.[0]) setActive(best[0]);
      },
      { rootMargin: '-20% 0px -55% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    for (const node of headings) observer.observe(node);
    return () => observer.disconnect();
  }, [items]);

  const jump = useCallback((event: MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    scrollToSection(id);
    setActive(id);
  }, []);

  return (
    <nav aria-label={title} className={className}>
      <div
        className={cn(
          'rounded-lg border border-border bg-surface shadow-xs',
          compact ? 'px-4 py-3' : 'p-4',
        )}
      >
        <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.08em] text-foreground uppercase">
          <span className="grid size-7 place-items-center rounded-md bg-primary-soft text-primary" aria-hidden>
            <ListTree className="size-3.5" />
          </span>
          {title}
        </p>
        <ol className="mt-3 space-y-0.5">
          {items.map((entry) => {
            const current = active === entry.id;
            return (
              <li key={entry.id} className={entry.level === 3 ? 'pl-3' : undefined}>
                <a
                  href={`#${entry.id}`}
                  onClick={(event) => jump(event, entry.id)}
                  aria-current={current ? 'location' : undefined}
                  className={cn(
                    'block rounded-md py-1.5 pr-2 text-[0.8125rem] leading-snug transition-[color,background-color,box-shadow] duration-200',
                    entry.level === 3 ? 'pl-5' : 'pl-3',
                    current
                      ? 'bg-primary-soft font-medium text-primary shadow-[inset_3px_0_0_0_var(--primary)]'
                      : 'text-muted hover:bg-surface-muted hover:text-foreground',
                  )}
                >
                  {entry.text}
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

/** Sticky sidebar navigation on large screens. */
export function ArticleOutlineAside({ outline, title }: { outline: OutlineEntry[]; title: string }) {
  return (
    <div className="hidden lg:block">
      <div className="sticky top-32">
        <OutlineNav outline={outline} title={title} />
      </div>
    </div>
  );
}

/** Collapsible outline before the article body on smaller screens. */
export function ArticleOutlineMobile({ outline, title }: { outline: OutlineEntry[]; title: string }) {
  const t = useTranslations('public');
  const count = outline.filter((entry) => entry.level <= 3).length;
  return (
    <details className="group mb-8 lg:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 shadow-xs marker:content-none [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <span className="grid size-7 place-items-center rounded-md bg-primary-soft text-primary" aria-hidden>
            <ListTree className="size-3.5" />
          </span>
          {title}
        </span>
        <span className="text-xs text-muted group-open:hidden">{t('outlineSections', { count })}</span>
        <span className="hidden text-xs text-primary group-open:inline">{t('outlineClose')}</span>
      </summary>
      <div className="mt-2">
        <OutlineNav outline={outline} title={title} compact />
      </div>
    </details>
  );
}