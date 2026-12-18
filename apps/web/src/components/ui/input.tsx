import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const inputClassName = cn(
  'flex h-11 w-full rounded-md border border-border-strong bg-surface px-3.5 text-[0.9375rem] text-foreground shadow-xs placeholder:text-subtle',
  'transition-[border-color,box-shadow] duration-150 ease-brand',
  'hover:border-foreground/30',
  'focus-visible:border-primary focus-visible:shadow-[var(--focus)]',
  'aria-invalid:border-error aria-invalid:focus-visible:shadow-[0_0_0_3px_rgb(180_35_24_/_18%)]',
  'disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-70',
);

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(inputClassName, className)} {...props} />;
}
