'use client';

import { cn } from '@/lib/utils';
import { Input } from './input';

/** Single-field date for admin filter bars. Value is `YYYY-MM-DD` or empty. */
export function FilterDate({
  id,
  value,
  onChange,
  min,
  max,
  className,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Input
      id={id}
      type="date"
      value={value}
      min={min}
      max={max}
      disabled={disabled}
      className={cn('min-w-0 [color-scheme:light] dark:[color-scheme:dark]', className)}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}