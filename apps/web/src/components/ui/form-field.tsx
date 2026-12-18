import { AlertCircle } from 'lucide-react';
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Label } from './label';

type DescribedProps = {
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
};

export function FormField({
  id,
  label,
  hint,
  error,
  action,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** Optional element aligned with the label, such as a "Forgot password?" link. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

  const control = isValidElement<DescribedProps>(children)
    ? cloneElement(children as ReactElement<DescribedProps>, {
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : children.props['aria-invalid'],
      })
    : children;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        {action}
      </div>
      {control}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-[0.8125rem] leading-5 text-error" role="alert">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-[0.8125rem] leading-5 text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
