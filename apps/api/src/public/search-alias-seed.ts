/**
 * Original hardcoded alias groups, kept only as the seed source of truth for tests
 * and documentation. Runtime search loads equivalent terms from the database.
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

export type SeededSearchAlias = {
  seedKey: string;
  alias: string;
  canonicalTerm: string;
};

export function seededSearchAliases(): SeededSearchAlias[] {
  return SEARCH_ALIAS_GROUPS.flatMap((group) =>
    group.aliases.map((alias) => ({
      seedKey: `${group.canonical}:${alias}`,
      alias,
      canonicalTerm: group.canonical,
    })),
  );
}
