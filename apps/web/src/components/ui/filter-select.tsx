'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { cn } from '@/lib/utils';

const ALL = '__all__';

export type FilterOption = { value: string; label: string };

/** Radix select for filter toolbars; empty string means the placeholder / “any” option. */
export function FilterSelect({
  id,
  'aria-label': ariaLabel,
  value,
  onValueChange,
  placeholder,
  options,
  className,
  showAllOption = true,
}: {
  id?: string;
  'aria-label'?: string;
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  options: FilterOption[];
  className?: string;
  /** When false, every option must have a value (e.g. sort order). */
  showAllOption?: boolean;
}) {
  const selectValue = showAllOption ? value || ALL : value;
  return (
    <Select
      value={selectValue}
      onValueChange={(next) => onValueChange(showAllOption && next === ALL ? '' : next)}
    >
      <SelectTrigger id={id} aria-label={ariaLabel ?? placeholder} className={cn('w-full', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {showAllOption ? <SelectItem value={ALL}>{placeholder}</SelectItem> : null}
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}