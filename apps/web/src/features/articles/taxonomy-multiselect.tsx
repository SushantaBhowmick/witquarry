'use client';

import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { TaxonomyOption, TaxonomyRef } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * Searchable multi-select. New choices come only from enabled options; selections that were
 * disabled later stay until the author removes them, marked with a warning.
 */
export function TaxonomyMultiSelect({
  label,
  placeholder,
  selected,
  max,
  options,
  search,
  disabled,
  onChange,
}: {
  label: string;
  placeholder: string;
  selected: TaxonomyRef[];
  max: number;
  /** Fixed option list, filtered locally. */
  options?: TaxonomyOption[];
  /** Server search, used when `options` isn't given. */
  search?: (query: string) => Promise<TaxonomyOption[]>;
  disabled?: boolean;
  onChange: (next: TaxonomyRef[]) => void;
}) {
  const t = useTranslations('articleEditor');
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<TaxonomyOption[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!search || !open) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      search(query.trim())
        .then((found) => !cancelled && setRemote(found))
        .catch(() => !cancelled && setRemote([]));
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, query, open]);

  const chosen = new Set(selected.map((item) => item.id));
  const needle = query.trim().toLowerCase();
  const pool = options ? options.filter((option) => option.name.toLowerCase().includes(needle)) : remote;
  const matches = pool.filter((option) => !chosen.has(option.id)).slice(0, 8);
  const full = selected.length >= max;

  function add(option: TaxonomyOption) {
    if (full) {
      return;
    }
    onChange([...selected, { ...option, isActive: true }]);
    setQuery('');
    setActive(0);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs text-muted">{t('selectedCount', { count: selected.length, max })}</span>
      </div>
      {selected.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {selected.map((item) => (
            <li
              key={item.id}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-2.5 text-[0.8125rem]',
                item.isActive ? 'border-border bg-surface-muted/60 text-foreground' : 'border-warning/40 bg-warning-soft text-warning',
              )}
              title={item.isActive ? undefined : t('disabledSelection')}
            >
              {item.isActive ? null : <AlertTriangle className="size-3.5" aria-hidden />}
              {item.name}
              {item.isActive ? null : <span className="sr-only">{t('disabledSelection')}</span>}
              <button
                type="button"
                className="grid size-5 place-items-center rounded-full text-muted hover:bg-surface hover:text-foreground"
                aria-label={t('removeItem', { name: item.name })}
                disabled={disabled}
                onClick={() => onChange(selected.filter((other) => other.id !== item.id))}
              >
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="relative">
        <Input
          id={id}
          role="combobox"
          aria-expanded={open && matches.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${listId}-${matches[active].id}` : undefined}
          autoComplete="off"
          maxLength={60}
          disabled={disabled || full}
          placeholder={full ? t('limitReached') : placeholder}
          value={query}
          className="h-10"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
              setActive((index) => Math.min(index + 1, Math.max(matches.length - 1, 0)));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
            } else if (event.key === 'Enter' && open && matches[active]) {
              event.preventDefault();
              add(matches[active]);
            } else if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        {open && !full ? (
          <ul
            id={listId}
            role="listbox"
            className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-lg"
          >
            {matches.length === 0 ? (
              <li className="px-2.5 py-2 text-sm text-muted">{t('noMatches')}</li>
            ) : (
              matches.map((option, index) => (
                <li
                  key={option.id}
                  id={`${listId}-${option.id}`}
                  role="option"
                  aria-selected={index === active}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-2 text-sm text-foreground',
                    index === active && 'bg-surface-muted',
                  )}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => add(option)}
                >
                  {option.name}
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
