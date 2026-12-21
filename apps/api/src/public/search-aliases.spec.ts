import { describe, expect, it } from 'vitest';
import { buildPrefixTsQuery, extractFuzzyTokens, normalizeQuery } from './public-search.service.js';
import { expandSearchAliases } from './search-aliases.js';

describe('search-aliases', () => {
  it('expands acronyms to equivalent phrases (case-insensitive)', () => {
    expect(expandSearchAliases('LLM')).toEqual(
      expect.arrayContaining(['large language model', 'large language models']),
    );
    expect(expandSearchAliases('llm')).toEqual(
      expect.arrayContaining(['large language model', 'large language models']),
    );
    expect(expandSearchAliases('AI')).toContain('artificial intelligence');
    expect(expandSearchAliases('JWST')).toContain('james webb space telescope');
    expect(expandSearchAliases('JS')).toContain('javascript');
    expect(expandSearchAliases('TS')).toContain('typescript');
  });

  it('expands full phrases back to acronyms', () => {
    expect(expandSearchAliases('large language models')).toContain('llm');
    expect(expandSearchAliases('Artificial Intelligence')).toContain('ai');
    expect(expandSearchAliases('Application Programming Interface')).toContain('api');
  });

  it('supports multi-word queries containing abbreviations', () => {
    const expansions = expandSearchAliases('LLM predictions');
    expect(expansions).toContain('large language model predictions');
    expect(expansions).toContain('large language models predictions');
  });

  it('does not replace substrings inside unrelated words', () => {
    expect(expandSearchAliases('mail')).toEqual([]);
    expect(expandSearchAliases('builds')).toEqual([]);
    expect(expandSearchAliases('rapid')).toEqual([]);
    expect(expandSearchAliases('typescripts')).toEqual([]);
  });

  it('bounds the number of expansions', () => {
    expect(expandSearchAliases('LLM AI ML NLP JS TS').length).toBeLessThanOrEqual(6);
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
