'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, inputClassName } from '@/components/ui/input';

export type TaxonomyFilters = { q: string; status: '' | 'active' | 'inactive' };

export function useTaxonomyQuery(pageSize: number) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<TaxonomyFilters>({ q: '', status: '' });
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.q === search.trim() ? current : { ...current, q: search.trim() }));
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (filters.q) {
    query.set('q', filters.q);
  }
  if (filters.status) {
    query.set('status', filters.status);
  }

  return {
    search,
    setSearch,
    status: filters.status,
    setStatus: (status: TaxonomyFilters['status']) => {
      setFilters((current) => ({ ...current, status }));
      setPage(1);
    },
    page,
    setPage,
    filtered: Boolean(filters.q || filters.status),
    queryString: query.toString(),
  };
}

export function TaxonomyToolbar({
  idPrefix,
  search,
  onSearch,
  status,
  onStatus,
  labels,
}: {
  idPrefix: string;
  search: string;
  onSearch: (value: string) => void;
  status: TaxonomyFilters['status'];
  onStatus: (value: TaxonomyFilters['status']) => void;
  labels: { search: string; anyStatus: string; active: string; disabled: string };
}) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" aria-hidden />
        <Input
          id={`${idPrefix}-search`}
          type="search"
          aria-label={labels.search}
          placeholder={labels.search}
          maxLength={80}
          className="pl-10"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
      <select
        id={`${idPrefix}-status`}
        aria-label={labels.anyStatus}
        className={cn(inputClassName, 'appearance-auto sm:w-44')}
        value={status}
        onChange={(event) => onStatus(event.target.value as TaxonomyFilters['status'])}
      >
        <option value="">{labels.anyStatus}</option>
        <option value="active">{labels.active}</option>
        <option value="inactive">{labels.disabled}</option>
      </select>
    </div>
  );
}

export function Pager({
  page,
  pages,
  onPage,
  labels,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  labels: { pageOf: string; previous: string; next: string };
}) {
  if (pages <= 1) {
    return null;
  }
  return (
    <nav className="mt-4 flex items-center justify-between gap-3" aria-label={labels.pageOf}>
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {labels.previous}
      </Button>
      <span className="text-sm text-muted">{labels.pageOf}</span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {labels.next}
      </Button>
    </nav>
  );
}
