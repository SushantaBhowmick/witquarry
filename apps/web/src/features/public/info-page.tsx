import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { PageIntro } from '@/features/public/page-parts';
import { Container } from '@/components/ui/container';

export type TocItem = { id: string; label: string };

export function InfoPage({
  eyebrow,
  title,
  description,
  toc,
  tocLabel,
  banner,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  toc?: TocItem[];
  tocLabel?: string;
  banner?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Container className="py-10 md:py-14">
      <PageIntro eyebrow={eyebrow} title={title} description={description} />
      {banner}
      <div className={toc && toc.length > 0 ? 'mt-10 grid gap-10 lg:grid-cols-[minmax(0,14rem)_minmax(0,42rem)] lg:items-start' : 'mt-10 max-w-[42rem]'}>
        {toc && toc.length > 0 ? (
          <nav aria-label={tocLabel} className="lg:sticky lg:top-24">
            <p className="text-xs font-semibold tracking-[0.08em] text-subtle uppercase">{tocLabel}</p>
            <ol className="mt-3 space-y-2 text-sm">
              {toc.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="text-muted no-underline hover:text-foreground">
                    {item.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className="min-w-0 space-y-10">{children}</div>
      </div>
    </Container>
  );
}

export function InfoSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="font-serif text-[1.5rem] leading-snug tracking-tight text-foreground">{title}</h2>
      <div className="mt-3 space-y-3 text-[1.0625rem] leading-8 text-muted">{children}</div>
    </section>
  );
}

export function DraftBanner({ children }: { children: ReactNode }) {
  return (
    <p
      role="note"
      className="mt-8 rounded-md border border-border bg-warning-soft px-4 py-3 text-sm leading-6 text-foreground"
    >
      {children}
    </p>
  );
}

export function InfoLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium text-primary no-underline hover:underline">
      {children}
    </Link>
  );
}
