import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-surface p-6 shadow-xs',
        className,
      )}
      {...props}
    />
  );
}

/** A titled settings-style section: heading and description on top, content below. */
export function SectionCard({
  title,
  description,
  children,
  footer,
  className,
  id,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn('scroll-mt-24 rounded-lg border border-border bg-surface shadow-xs', className)}
    >
      <header className="border-b border-border px-5 py-4 md:px-6">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      </header>
      <div className="px-5 py-5 md:px-6">{children}</div>
      {footer ? (
        <footer className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface-muted/60 px-5 py-3 md:px-6">
          {footer}
        </footer>
      ) : null}
    </section>
  );
}
