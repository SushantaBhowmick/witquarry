export const SEARCH_QUERY_MAX = 100;

export function normalizeSearchInput(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, SEARCH_QUERY_MAX);
}

/**
 * Builds the next search route target, resetting pagination whenever the query changes
 * while preserving any other applicable filter parameters.
 */
export function buildSearchTarget(
  normalizedQuery: string,
  preservedParams: Record<string, string> = {},
): { pathname: '/search'; query?: Record<string, string> } {
  const query: Record<string, string> = { ...preservedParams };
  delete query.page;
  if (normalizedQuery) {
    query.q = normalizedQuery;
  } else {
    delete query.q;
  }
  return Object.keys(query).length > 0 ? { pathname: '/search', query } : { pathname: '/search' };
}

export function shouldSkipSearchSubmit(params: {
  nextQuery: string;
  activeQuery: string;
  activePage: number;
  isPending: boolean;
  pendingQuery: string | null;
  hasError: boolean;
}): boolean {
  const { nextQuery, activeQuery, activePage, isPending, pendingQuery, hasError } = params;
  if (isPending && pendingQuery === nextQuery) {
    return true;
  }
  if (!isPending && !hasError && nextQuery === activeQuery && activePage === 1) {
    return true;
  }
  return false;
}
