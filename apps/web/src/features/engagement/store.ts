'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { fetchViewerState, type ReactionCounts, type ReactionType, type ViewerState } from './api';

export type ArticleView = ViewerState['articles'][string];
export type AuthorView = ViewerState['authors'][string];
/** `view` is the signed-in reader's own state; the numbers are public and shared by all copies. */
export type ArticleEntry = { view?: ArticleView; counts?: ReactionCounts };
export type AuthorEntry = { view?: AuthorView; followers?: number };

/** The API accepts at most this many IDs of each kind per request. */
const BATCH = 50;

/**
 * Engagement state for the controls on the current page, so every copy of a control (the
 * article's top and bottom bars, two follow buttons) shows the same thing. Controls ask for
 * their IDs while mounting; requests in the same tick share one call. Viewer state belongs to
 * one account and is dropped when the signed-in account changes. Memory only, per tab.
 */
const articles = new Map<string, ArticleEntry>();
const authors = new Map<string, AuthorEntry>();
const requested = new Set<string>();
/** How many mounted controls show each entry, so a new account can ask for all of them again. */
const mounted = new Map<string, number>();
const pending = { articles: new Set<string>(), authors: new Set<string>() };
const listeners = new Set<() => void>();
/** Bumped by every local change, so an older response never overwrites a newer action. */
const writes = new Map<string, number>();
let owner: string | null = null;
let scheduled = false;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setOwner(userId: string | null) {
  if (owner === userId) return;
  owner = userId;
  for (const [id, entry] of articles) articles.set(id, { counts: entry.counts });
  for (const [id, entry] of authors) authors.set(id, { followers: entry.followers });
  requested.clear();
  pending.articles.clear();
  pending.authors.clear();
  if (owner) {
    for (const key of mounted.keys()) {
      const [kind, id] = key.split(':') as ['articles' | 'authors', string];
      want(kind, id);
    }
  }
  emit();
}

/** Registers a mounted control; returns its cleanup. `userId` undefined means "not known yet". */
function show(kind: 'articles' | 'authors', id: string, userId: string | null | undefined) {
  const key = `${kind}:${id}`;
  mounted.set(key, (mounted.get(key) ?? 0) + 1);
  if (userId !== undefined) setOwner(userId);
  if (owner && owner === userId) want(kind, id);
  return () => {
    const count = (mounted.get(key) ?? 1) - 1;
    if (count > 0) mounted.set(key, count);
    else mounted.delete(key);
  };
}

function want(kind: 'articles' | 'authors', id: string) {
  const key = `${kind}:${id}`;
  if (requested.has(key)) return;
  requested.add(key);
  pending[kind].add(id);
  if (!scheduled) {
    scheduled = true;
    setTimeout(() => void flush(), 0);
  }
}

async function flush() {
  scheduled = false;
  const account = owner;
  const articleIds = [...pending.articles].slice(0, BATCH);
  const authorIds = [...pending.authors].slice(0, BATCH);
  for (const id of articleIds) pending.articles.delete(id);
  for (const id of authorIds) pending.authors.delete(id);
  if (pending.articles.size > 0 || pending.authors.size > 0) {
    scheduled = true;
    setTimeout(() => void flush(), 0);
  }
  if (!account || (articleIds.length === 0 && authorIds.length === 0)) return;
  const before = new Map(writes);
  const untouched = (key: string) => writes.get(key) === before.get(key);
  try {
    const state = await fetchViewerState(articleIds, authorIds);
    if (owner !== account) return;
    for (const [id, view] of Object.entries(state.articles)) {
      if (untouched(`articles:${id}`)) articles.set(id, { ...articles.get(id), view });
    }
    for (const [id, view] of Object.entries(state.authors)) {
      if (untouched(`authors:${id}`)) authors.set(id, { ...authors.get(id), view });
    }
    emit();
  } catch {
    // Unknown state: controls stay neutral, and the next mount asks again.
    for (const id of articleIds) requested.delete(`articles:${id}`);
    for (const id of authorIds) requested.delete(`authors:${id}`);
  }
}

export const readArticle = (id: string) => articles.get(id);
export const readAuthor = (id: string) => authors.get(id);

/**
 * Shared entry for one article; viewer state is requested only for a signed-in reader.
 * `userId` is undefined while the session is still loading, which leaves the cache alone.
 */
export function useArticleEntry(articleId: string, userId: string | null | undefined): ArticleEntry {
  useEffect(() => show('articles', articleId, userId), [articleId, userId]);
  const entry = useSyncExternalStore(subscribe, () => readArticle(articleId), () => undefined);
  const current = useSyncExternalStore(subscribe, () => Boolean(userId) && owner === userId, () => false);
  return { view: current ? entry?.view : undefined, counts: entry?.counts };
}

export function useAuthorEntry(authorId: string, userId: string | null | undefined): AuthorEntry {
  useEffect(() => show('authors', authorId, userId), [authorId, userId]);
  const entry = useSyncExternalStore(subscribe, () => readAuthor(authorId), () => undefined);
  const current = useSyncExternalStore(subscribe, () => Boolean(userId) && owner === userId, () => false);
  return { view: current ? entry?.view : undefined, followers: entry?.followers };
}

type Change<E, T> = {
  next: (current: E) => E;
  send: () => Promise<T>;
  settle: (result: T, current: E) => E;
};

export const changeArticle = <T>(id: string, change: Change<ArticleEntry, T>) => run(articles, `articles:${id}`, id, change);
export const changeAuthor = <T>(id: string, change: Change<AuthorEntry, T>) => run(authors, `authors:${id}`, id, change);

/**
 * Applies `next` at once, sends the request, then keeps the server's answer only if no newer
 * change was made meanwhile. On failure the latest change rolls back to what was there before.
 * Resolves to the server result when it is still the latest, otherwise to null.
 */
async function run<E extends object, T>(map: Map<string, E>, key: string, id: string, change: Change<E, T>): Promise<T | null> {
  const version = (writes.get(key) ?? 0) + 1;
  writes.set(key, version);
  const previous = map.get(id) ?? ({} as E);
  map.set(id, change.next(previous));
  emit();
  try {
    const result = await change.send();
    if (writes.get(key) !== version) return null;
    map.set(id, change.settle(result, map.get(id) ?? ({} as E)));
    emit();
    return result;
  } catch (error) {
    if (writes.get(key) === version) {
      map.set(id, previous);
      emit();
    }
    throw error;
  }
}

/** Counts after the reader moves from one reaction to another; never below zero. */
export function shiftCounts(counts: ReactionCounts, from: ReactionType | null, to: ReactionType | null): ReactionCounts {
  const result = { ...counts };
  if (from === 'LIKE') result.likes = Math.max(0, result.likes - 1);
  if (from === 'DISLIKE') result.dislikes = Math.max(0, result.dislikes - 1);
  if (to === 'LIKE') result.likes += 1;
  if (to === 'DISLIKE') result.dislikes += 1;
  return result;
}

/** Clicking the active reaction removes it; clicking the other one switches. */
export function toggledReaction(current: ReactionType | null, clicked: ReactionType): ReactionType | null {
  return current === clicked ? null : clicked;
}
