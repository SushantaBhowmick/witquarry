'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Topic } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { TopicIcon } from './topic-icon';

export function TopicPicker({
  topics,
  selected,
  onChange,
  max,
  suggested,
  label,
  disabled,
  compact,
}: {
  topics: Topic[];
  selected: string[];
  onChange: (next: string[]) => void;
  max: number;
  suggested?: ReadonlySet<string>;
  label: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const t = useTranslations('topics');
  const full = selected.length >= max;

  function toggle(id: string) {
    if (selected.includes(id)) {
      onChange(selected.filter((value) => value !== id));
    } else if (!full) {
      onChange([...selected, id]);
    }
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground" aria-live="polite">
          {t('selectedCount', { count: selected.length, max })}
        </p>
        {full ? <p className="text-[0.8125rem] text-muted">{t('limitReached', { max })}</p> : null}
      </div>
      <ul
        role="list"
        aria-label={label}
        className={cn(
          'grid gap-3',
          compact ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-3',
        )}
      >
        {topics.map((topic) => {
          const active = selected.includes(topic.id);
          const blocked = disabled || (!active && full);
          return (
            <li key={topic.id}>
              <button
                type="button"
                aria-pressed={active}
                disabled={blocked}
                onClick={() => toggle(topic.id)}
                className={cn(
                  'group relative flex h-full w-full items-start gap-3 rounded-lg border bg-surface text-left shadow-xs transition-[border-color,background-color,box-shadow] duration-150 ease-brand',
                  compact ? 'p-3' : 'p-4',
                  'focus-visible:shadow-[var(--focus)] focus-visible:outline-none',
                  active
                    ? 'border-primary bg-primary-softer ring-1 ring-primary'
                    : 'border-border hover:border-border-strong hover:bg-surface-muted/50',
                  blocked && 'cursor-not-allowed opacity-55 hover:border-border hover:bg-surface',
                )}
              >
                <span
                  className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-md transition-colors',
                    active ? 'bg-primary text-white' : 'bg-primary-soft text-primary',
                  )}
                >
                  <TopicIcon icon={topic.icon} className="size-5" />
                </span>
                <span className="min-w-0 flex-1 pr-6">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[0.9375rem] font-medium text-foreground">{topic.name}</span>
                    {suggested?.has(topic.id) ? (
                      <span className="rounded-sm bg-warning-soft px-1.5 text-[0.6875rem] leading-5 font-medium text-[#8a3f06]">
                        {t('suggested')}
                      </span>
                    ) : null}
                  </span>
                  {!compact && topic.description ? (
                    <span className="mt-1 block text-[0.8125rem] leading-5 text-muted">
                      {topic.description}
                    </span>
                  ) : null}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-3 right-3 grid size-5 place-items-center rounded-full border transition-colors',
                    active ? 'border-primary bg-primary text-white' : 'border-border-strong bg-surface',
                  )}
                >
                  {active ? <Check className="size-3.5" strokeWidth={3} /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
