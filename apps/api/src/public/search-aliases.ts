/**
 * Centralized, bidirectional search alias configuration for common technical acronyms
 * and abbreviations. Each group lists equivalent canonical forms (singular and plural
 * where appropriate). Expansion is case-insensitive and strictly bounded to token/phrase
 * boundaries so substrings inside unrelated words (e.g. "mail" -> "ai") are never touched.
 */
export interface SearchAliasGroup {
  readonly canonical: string;
  readonly aliases: readonly string[];
}

export const SEARCH_ALIAS_GROUPS: readonly SearchAliasGroup[] = [
  { canonical: 'llm', aliases: ['llms', 'large language model', 'large language models'] },
  { canonical: 'ai', aliases: ['artificial intelligence'] },
  { canonical: 'ml', aliases: ['machine learning'] },
  { canonical: 'nlp', aliases: ['natural language processing'] },
  { canonical: 'js', aliases: ['javascript'] },
  { canonical: 'ts', aliases: ['typescript'] },
  { canonical: 'db', aliases: ['dbs', 'database', 'databases'] },
  { canonical: 'sql', aliases: ['structured query language'] },
  { canonical: 'seo', aliases: ['search engine optimization'] },
  { canonical: 'ui', aliases: ['user interface', 'user interfaces'] },
  { canonical: 'ux', aliases: ['user experience'] },
  {
    canonical: 'api',
    aliases: ['apis', 'application programming interface', 'application programming interfaces'],
  },
  { canonical: 'jwst', aliases: ['james webb space telescope'] },
];

const MAX_EXPANDED_QUERIES = 6;

interface AliasEntry {
  term: string;
  pattern: RegExp;
  equivalents: readonly string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildEntries(): AliasEntry[] {
  const entries: AliasEntry[] = [];
  for (const group of SEARCH_ALIAS_GROUPS) {
    const allTerms = [group.canonical, ...group.aliases];
    for (const term of allTerms) {
      const equivalents = allTerms.filter((candidate) => candidate !== term);
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'giu');
      entries.push({ term, pattern, equivalents });
    }
  }
  // Match longer multi-word phrases before shorter single tokens so phrase equivalence wins.
  return entries.sort((a, b) => b.term.length - a.term.length);
}

const ALIAS_ENTRIES = buildEntries();

/**
 * Returns bounded equivalent queries for recognized acronyms/phrases in `query`.
 * The original query is NOT included in the returned array; callers always evaluate
 * the original query first and use these expansions as secondary matches.
 */
export function expandSearchAliases(query: string): string[] {
  const normalized = query.trim();
  if (!normalized) {
    return [];
  }
  const lowerOriginal = normalized.toLowerCase();
  const seen = new Set<string>([lowerOriginal]);
  const expansions: string[] = [];

  for (const entry of ALIAS_ENTRIES) {
    entry.pattern.lastIndex = 0;
    if (!entry.pattern.test(normalized)) {
      continue;
    }
    for (const equivalent of entry.equivalents) {
      entry.pattern.lastIndex = 0;
      const replaced = normalized.replace(entry.pattern, equivalent).replace(/\s+/g, ' ').trim();
      const key = replaced.toLowerCase();
      if (replaced && !seen.has(key)) {
        seen.add(key);
        expansions.push(replaced);
        if (expansions.length >= MAX_EXPANDED_QUERIES) {
          return expansions;
        }
      }
    }
  }

  return expansions;
}
