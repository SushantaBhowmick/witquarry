import { describe, expect, it } from 'vitest';
import {
  SEARCH_QUERY_MAX,
  buildSearchTarget,
  normalizeSearchInput,
  shouldSkipSearchSubmit,
} from './search-state';

describe('search-shell helpers', () => {
  it('normalizes whitespace and enforces max query length', () => {
    expect(normalizeSearchInput('  large   language\tmodels  ')).toBe('large language models');
    expect(normalizeSearchInput('a'.repeat(SEARCH_QUERY_MAX + 25))).toHaveLength(SEARCH_QUERY_MAX);
  });

  it('resets pagination when building a search target while preserving other params', () => {
    expect(buildSearchTarget('llm', { page: '3', topic: 'ai' })).toEqual({
      pathname: '/search',
      query: { topic: 'ai', q: 'llm' },
    });
    expect(buildSearchTarget('', { page: '2' })).toEqual({
      pathname: '/search',
    });
    expect(buildSearchTarget('', { page: '2', topic: 'ai' })).toEqual({
      pathname: '/search',
      query: { topic: 'ai' },
    });
  });

  it('prevents duplicate submission of the same pending or already-active query', () => {
    // Repeated Enter / click while the same query is already pending
    expect(
      shouldSkipSearchSubmit({
        nextQuery: 'llm',
        activeQuery: '',
        activePage: 1,
        isPending: true,
        pendingQuery: 'llm',
        hasError: false,
      }),
    ).toBe(true);

    // Submitting the exact same query already shown on page 1 without error
    expect(
      shouldSkipSearchSubmit({
        nextQuery: 'llm',
        activeQuery: 'llm',
        activePage: 1,
        isPending: false,
        pendingQuery: null,
        hasError: false,
      }),
    ).toBe(true);
  });

  it('allows a new query to supersede a pending query', () => {
    expect(
      shouldSkipSearchSubmit({
        nextQuery: 'typescript',
        activeQuery: 'llm',
        activePage: 1,
        isPending: true,
        pendingQuery: 'javascript',
        hasError: false,
      }),
    ).toBe(false);
  });

  it('allows resubmission after an error or when returning from a later page', () => {
    expect(
      shouldSkipSearchSubmit({
        nextQuery: 'llm',
        activeQuery: 'llm',
        activePage: 1,
        isPending: false,
        pendingQuery: null,
        hasError: true,
      }),
    ).toBe(false);

    expect(
      shouldSkipSearchSubmit({
        nextQuery: 'llm',
        activeQuery: 'llm',
        activePage: 2,
        isPending: false,
        pendingQuery: null,
        hasError: false,
      }),
    ).toBe(false);
  });
});
