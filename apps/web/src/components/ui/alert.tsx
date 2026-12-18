import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'flex items-start gap-3 rounded-md border px-3.5 py-3 text-sm leading-5',
  {
    variants: {
      tone: {
        info: 'border-primary/15 bg-primary-softer text-foreground',
        success: 'border-success/20 bg-success-soft text-success',
        warning: 'border-warning/25 bg-warning-soft text-[#8a3f06]',
        error: 'border-error/20 bg-error-soft text-error',
      },
    },
    defaultVariants: { tone: 'info' },
  },
);

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  error: AlertCircle,
} as const;

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: VariantProps<typeof alertVariants> & {
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const Icon = ICONS[tone ?? 'info'];
  const urgent = tone === 'error' || tone === 'warning';
  return (
    <div
      role={urgent ? 'alert' : 'status'}
      className={cn(alertVariants({ tone }), 'animate-fade-in', className)}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', tone === 'info' && 'text-primary')} aria-hidden />
      <div className="min-w-0 space-y-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? <div className={title ? 'text-foreground/80' : undefined}>{children}</div> : null}
      </div>
    </div>
  );
}
