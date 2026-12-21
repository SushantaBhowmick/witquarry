/**
 * Bidirectional search alias expansion. Equivalent terms come from the active
 * dictionary rows supplied by the caller; this module never reads a hardcoded
 * runtime dictionary.
 */
export const MAX_EXPANDED_QUERIES = 6;
export const SEARCH_ALIAS_MIN_LENGTH = 2;
export const SEARCH_ALIAS_MAX_LENGTH = 80;
const ALIAS_CHARSET = /^[\p{L}\p{N}][\p{L}\p{N} +#.\-/]*$/u;

export type SearchAliasTerm = {
  alias: string;
  canonicalTerm: string;
};

export function normalizeAliasTerm(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isValidAliasTerm(value: string): boolean {
  const trimmed = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return (
    trimmed.length >= SEARCH_ALIAS_MIN_LENGTH &&
    trimmed.length <= SEARCH_ALIAS_MAX_LENGTH &&
    ALIAS_CHARSET.test(trimmed)
  );
}

interface AliasEntry {
  term: string;
  pattern: RegExp;
  equivalents: readonly string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function addEdge(graph: Map<string, Set<string>>, left: string, right: string): void {
  const a = graph.get(left) ?? new Set<string>();
  a.add(right);
  graph.set(left, a);
  const b = graph.get(right) ?? new Set<string>();
  b.add(left);
  graph.set(right, b);
}

function componentOf(graph: Map<string, Set<string>>, start: string): Set<string> {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const term = stack.pop()!;
    if (seen.has(term)) continue;
    seen.add(term);
    for (const next of graph.get(term) ?? []) {
      if (!seen.has(next)) stack.push(next);
    }
  }
  return seen;
}

/** Connected equivalent-term groups from active alias pairs. */
export function aliasGroupsFromRows(rows: readonly SearchAliasTerm[]): string[][] {
  const graph = new Map<string, Set<string>>();
  for (const row of rows) {
    const alias = normalizeAliasTerm(row.alias);
    const canonical = normalizeAliasTerm(row.canonicalTerm);
    if (!alias || !canonical || alias === canonical) continue;
    addEdge(graph, alias, canonical);
  }

  const groups: string[][] = [];
  const visited = new Set<string>();
  for (const term of graph.keys()) {
    if (visited.has(term)) continue;
    const group = [...componentOf(graph, term)].sort((a, b) => b.length - a.length || a.localeCompare(b));
    for (const item of group) visited.add(item);
    groups.push(group);
  }
  return groups;
}

export function aliasGraph(rows: readonly SearchAliasTerm[]): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  for (const row of rows) {
    const alias = normalizeAliasTerm(row.alias);
    const canonical = normalizeAliasTerm(row.canonicalTerm);
    if (!alias || !canonical || alias === canonical) continue;
    addEdge(graph, alias, canonical);
  }
  return graph;
}

export function termsShareComponent(
  rows: readonly SearchAliasTerm[],
  left: string,
  right: string,
): boolean {
  const graph = aliasGraph(rows);
  const a = normalizeAliasTerm(left);
  const b = normalizeAliasTerm(right);
  if (!graph.has(a) || !graph.has(b)) return false;
  return componentOf(graph, a).has(b);
}

function buildEntries(rows: readonly SearchAliasTerm[]): AliasEntry[] {
  const entries: AliasEntry[] = [];
  for (const group of aliasGroupsFromRows(rows)) {
    for (const term of group) {
      const equivalents = group.filter((candidate) => candidate !== term);
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'giu');
      entries.push({ term, pattern, equivalents });
    }
  }
  return entries.sort((a, b) => b.term.length - a.term.length);
}

/**
 * Returns bounded equivalent queries for recognized acronyms/phrases in `query`.
 * The original query is not included; callers always evaluate it first.
 */
export function expandSearchAliases(query: string, rows: readonly SearchAliasTerm[]): string[] {
  const normalized = query.trim();
  if (!normalized || rows.length === 0) {
    return [];
  }
  const lowerOriginal = normalized.toLowerCase();
  const seen = new Set<string>([lowerOriginal]);
  const expansions: string[] = [];

  for (const entry of buildEntries(rows)) {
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
