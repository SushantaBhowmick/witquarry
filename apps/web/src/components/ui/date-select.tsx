'use client';

import { useLocale } from 'next-intl';
import { cn } from '@/lib/utils';
import { useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

type Parts = { day: string; month: string; year: string };

function split(value: string): Parts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? { year: match[1], month: match[2], day: match[3] } : { day: '', month: '', year: '' };
}

function daysIn(year: string, month: string): number {
  if (!month) {
    return 31;
  }
  // A leap year until the year is chosen, so 29 February stays selectable.
  return new Date(Date.UTC(year ? Number(year) : 2000, Number(month), 0)).getUTCDate();
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Day / month / year dropdowns that emit `YYYY-MM-DD` once all three are chosen, otherwise ''.
 * The first trigger takes `id` so an external label focuses it.
 */
export function DateSelect({
  id,
  value,
  onChange,
  minYear,
  maxYear,
  labels,
  disabled,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  minYear: number;
  maxYear: number;
  labels: { day: string; month: string; year: string };
  disabled?: boolean;
  className?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
}) {
  const locale = useLocale();
  const [draft, setDraft] = useState<{ source: string; parts: Parts }>(() => ({
    source: value,
    parts: split(value),
  }));
  const parts = draft.source === value ? draft.parts : split(value);

  const months = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
    return Array.from({ length: 12 }, (_, i) => ({
      value: pad(i + 1),
      label: format.format(new Date(Date.UTC(2000, i, 1))),
    }));
  }, [locale]);

  const years = useMemo(
    () => Array.from({ length: maxYear - minYear + 1 }, (_, i) => String(maxYear - i)),
    [minYear, maxYear],
  );

  const dayCount = daysIn(parts.year, parts.month);

  function update(patch: Partial<Parts>) {
    const next = { ...parts, ...patch };
    if (next.day && Number(next.day) > daysIn(next.year, next.month)) {
      next.day = '';
    }
    const emitted = next.day && next.month && next.year ? `${next.year}-${next.month}-${next.day}` : '';
    setDraft({ source: emitted, parts: next });
    onChange(emitted);
  }

  const shared = {
    disabled,
    'aria-describedby': describedBy,
    'aria-invalid': invalid,
  };

  return (
    <div className={cn('grid grid-cols-[5.5rem_minmax(0,1fr)_6.5rem] gap-2 sm:max-w-sm', className)}>
      <Select value={parts.day} onValueChange={(day) => update({ day })} disabled={disabled}>
        <SelectTrigger id={id} aria-label={labels.day} {...shared}>
          <SelectValue placeholder={labels.day} />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: dayCount }, (_, i) => (
            <SelectItem key={i} value={pad(i + 1)}>
              {i + 1}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={parts.month} onValueChange={(month) => update({ month })} disabled={disabled}>
        <SelectTrigger aria-label={labels.month} {...shared}>
          <SelectValue placeholder={labels.month} />
        </SelectTrigger>
        <SelectContent>
          {months.map((month) => (
            <SelectItem key={month.value} value={month.value}>
              {month.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={parts.year} onValueChange={(year) => update({ year })} disabled={disabled}>
        <SelectTrigger aria-label={labels.year} className="tabular-nums" {...shared}>
          <SelectValue placeholder={labels.year} />
        </SelectTrigger>
        <SelectContent>
          {years.map((year) => (
            <SelectItem key={year} value={year} className="tabular-nums">
              {year}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
