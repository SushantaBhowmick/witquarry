import { describe, expect, it } from 'vitest';
import { buildPrefixTsQuery, extractFuzzyTokens, normalizeQuery } from './public-search.service.js';
import { SEARCH_ALIAS_GROUPS } from './search-alias-seed.js';
import { expandSearchAliases, isValidAliasTerm } from './search-aliases.js';

const SEEDED_ROWS = SEARCH_ALIAS_GROUPS.flatMap((group) =>
  group.aliases.map((alias) => ({ alias, canonicalTerm: group.canonical })),
);

describe('search-aliases', () => {
  it('expands acronyms to equivalent phrases (case-insensitive)', () => {
    expect(expandSearchAliases('LLM', SEEDED_ROWS)).toEqual(
      expect.arrayContaining(['large language model', 'large language models']),
    );
    expect(expandSearchAliases('llm', SEEDED_ROWS)).toEqual(
      expect.arrayContaining(['large language model', 'large language models']),
    );
    expect(expandSearchAliases('AI', SEEDED_ROWS)).toContain('artificial intelligence');
    expect(expandSearchAliases('JWST', SEEDED_ROWS)).toContain('james webb space telescope');
    expect(expandSearchAliases('JS', SEEDED_ROWS)).toContain('javascript');
    expect(expandSearchAliases('TS', SEEDED_ROWS)).toContain('typescript');
  });

  it('expands full phrases back to acronyms', () => {
    expect(expandSearchAliases('large language models', SEEDED_ROWS)).toContain('llm');
    expect(expandSearchAliases('Artificial Intelligence', SEEDED_ROWS)).toContain('ai');
    expect(expandSearchAliases('Application Programming Interface', SEEDED_ROWS)).toContain('api');
  });

  it('supports multi-word queries containing abbreviations', () => {
    const expansions = expandSearchAliases('LLM predictions', SEEDED_ROWS);
    expect(expansions).toContain('large language model predictions');
    expect(expansions).toContain('large language models predictions');
  });

  it('does not replace substrings inside unrelated words', () => {
    expect(expandSearchAliases('mail', SEEDED_ROWS)).toEqual([]);
    expect(expandSearchAliases('builds', SEEDED_ROWS)).toEqual([]);
    expect(expandSearchAliases('rapid', SEEDED_ROWS)).toEqual([]);
    expect(expandSearchAliases('typescripts', SEEDED_ROWS)).toEqual([]);
  });

  it('bounds the number of expansions', () => {
    expect(expandSearchAliases('LLM AI ML NLP JS TS', SEEDED_ROWS).length).toBeLessThanOrEqual(6);
  });

  it('does not expand a disabled alias that is absent from the active rows', () => {
    const withoutLlm = SEEDED_ROWS.filter((row) => row.canonicalTerm !== 'llm');
    expect(expandSearchAliases('LLM', withoutLlm)).toEqual([]);
  });

  it('rejects empty or unsafe administrator terms', () => {
    expect(isValidAliasTerm('LLM')).toBe(true);
    expect(isValidAliasTerm('C++')).toBe(true);
    expect(isValidAliasTerm('a')).toBe(false);
    expect(isValidAliasTerm('llm.*')).toBe(false);
  });
});

describe('public-search query helpers', () => {
  it('normalizes whitespace and strips control characters', () => {
    expect(normalizeQuery('  large   language\tmodels\u0000  ')).toBe('large language models');
    expect(normalizeQuery('a')).toBe('');
    expect(normalizeQuery('   ')).toBe('');
  });

  it('builds safe prefix tsquery strings', () => {
    expect(buildPrefixTsQuery('predic model')).toBe('predic:* & model:*');
    expect(buildPrefixTsQuery('a b')).toBeNull();
    expect(buildPrefixTsQuery('---')).toBeNull();
  });

  it('extracts only tokens >= 4 chars for fuzzy matching', () => {
    expect(extractFuzzyTokens('ai artifical intelligence db')).toEqual(['artifical', 'intelligence']);
    expect(extractFuzzyTokens('js ts db')).toEqual([]);
  });
});
