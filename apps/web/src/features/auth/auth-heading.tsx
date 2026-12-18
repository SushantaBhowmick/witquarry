import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function AuthHeading({
  title,
  subtitle,
  icon,
  tone = 'primary',
}: {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  tone?: 'primary' | 'success' | 'error';
}) {
  return (
    <div className="mb-8">
      {icon ? (
        <span
          aria-hidden
          className={cn(
            'mb-6 grid size-12 place-items-center rounded-full [&_svg]:size-6',
            tone === 'primary' && 'bg-primary-soft text-primary',
            tone === 'success' && 'bg-success-soft text-success',
            tone === 'error' && 'bg-error-soft text-error',
          )}
        >
          {icon}
        </span>
      ) : null}
      <h1 className="font-serif text-[2rem] leading-tight tracking-tight text-foreground">{title}</h1>
      {subtitle ? <p className="mt-2 text-[0.9375rem] text-muted">{subtitle}</p> : null}
    </div>
  );
}

export function AuthFooter({ children }: { children: ReactNode }) {
  return (
    <p className="mt-8 border-t border-border pt-6 text-center text-sm text-muted">{children}</p>
  );
}
