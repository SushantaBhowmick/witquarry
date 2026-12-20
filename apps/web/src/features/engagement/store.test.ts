import { describe, expect, it } from 'vitest';
import { changeArticle, changeAuthor, readArticle, readAuthor, shiftCounts, toggledReaction, type ArticleEntry } from './store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const view = { reaction: null, bookmarked: false, own: false } as const;

/** The reaction change the article bar makes: optimistic counts, then the server's numbers. */
function react(id: string, to: 'LIKE' | 'DISLIKE' | null, send: () => Promise<{ reaction: typeof to; likes: number; dislikes: number }>) {
  return changeArticle(id, {
    next: (current: ArticleEntry) => ({
      view: current.view && { ...current.view, reaction: to },
      counts: shiftCounts(current.counts ?? { likes: 0, dislikes: 0 }, current.view?.reaction ?? null, to),
    }),
    send,
    settle: (state, current) => ({
      view: current.view && { ...current.view, reaction: state.reaction },
      counts: { likes: state.likes, dislikes: state.dislikes },
    }),
  });
}

/** Seeds a known entry the way a viewer-state response would. */
async function seed(id: string, entry: ArticleEntry) {
  await changeArticle(id, { next: () => entry, send: () => Promise.resolve(null), settle: () => entry });
}

describe('shiftCounts', () => {
  it('moves one vote between like and dislike', () => {
    expect(shiftCounts({ likes: 3, dislikes: 1 }, null, 'LIKE')).toEqual({ likes: 4, dislikes: 1 });
    expect(shiftCounts({ likes: 3, dislikes: 1 }, 'LIKE', 'DISLIKE')).toEqual({ likes: 2, dislikes: 2 });
    expect(shiftCounts({ likes: 3, dislikes: 1 }, 'DISLIKE', null)).toEqual({ likes: 3, dislikes: 0 });
    expect(shiftCounts({ likes: 3, dislikes: 1 }, 'LIKE', 'LIKE')).toEqual({ likes: 3, dislikes: 1 });
  });

  it('never goes below zero, even from stale counts', () => {
    expect(shiftCounts({ likes: 0, dislikes: 0 }, 'LIKE', null)).toEqual({ likes: 0, dislikes: 0 });
    expect(shiftCounts({ likes: 0, dislikes: 0 }, 'DISLIKE', 'LIKE')).toEqual({ likes: 1, dislikes: 0 });
  });
});

describe('toggledReaction', () => {
  it('removes the active reaction and switches to the other one', () => {
    expect(toggledReaction(null, 'LIKE')).toBe('LIKE');
    expect(toggledReaction('LIKE', 'LIKE')).toBeNull();
    expect(toggledReaction('LIKE', 'DISLIKE')).toBe('DISLIKE');
    expect(toggledReaction('DISLIKE', 'DISLIKE')).toBeNull();
  });
});

describe('optimistic changes', () => {
  it('shows the change at once and then keeps the server state', async () => {
    await seed('a1', { view, counts: { likes: 2, dislikes: 0 } });
    const response = deferred<{ reaction: 'LIKE'; likes: number; dislikes: number }>();
    const done = react('a1', 'LIKE', () => response.promise);

    expect(readArticle('a1')).toEqual({ view: { ...view, reaction: 'LIKE' }, counts: { likes: 3, dislikes: 0 } });
    // Someone else liked it meanwhile: the authoritative count wins.
    response.resolve({ reaction: 'LIKE', likes: 4, dislikes: 0 });
    await expect(done).resolves.toEqual({ reaction: 'LIKE', likes: 4, dislikes: 0 });
    expect(readArticle('a1')).toEqual({ view: { ...view, reaction: 'LIKE' }, counts: { likes: 4, dislikes: 0 } });
  });

  it('rolls back exactly to the previous state when the request fails', async () => {
    const before = { view: { ...view, reaction: 'DISLIKE' as const }, counts: { likes: 5, dislikes: 2 } };
    await seed('a2', before);
    const response = deferred<never>();
    const done = react('a2', 'LIKE', () => response.promise);
    expect(readArticle('a2')?.counts).toEqual({ likes: 6, dislikes: 1 });

    response.reject(new Error('offline'));
    await expect(done).rejects.toThrow('offline');
    expect(readArticle('a2')).toEqual(before);
  });

  it('never lets an older response overwrite a newer action', async () => {
    await seed('a3', { view, counts: { likes: 0, dislikes: 0 } });
    const first = deferred<{ reaction: 'LIKE'; likes: number; dislikes: number }>();
    const second = deferred<{ reaction: 'DISLIKE'; likes: number; dislikes: number }>();
    const like = react('a3', 'LIKE', () => first.promise);
    const dislike = react('a3', 'DISLIKE', () => second.promise);

    second.resolve({ reaction: 'DISLIKE', likes: 0, dislikes: 1 });
    await dislike;
    // The first request lands late; its answer is stale and must be ignored.
    first.resolve({ reaction: 'LIKE', likes: 1, dislikes: 0 });
    await expect(like).resolves.toBeNull();
    expect(readArticle('a3')).toEqual({ view: { ...view, reaction: 'DISLIKE' }, counts: { likes: 0, dislikes: 1 } });
  });

  it('does not roll back a newer action when an older request fails', async () => {
    await seed('a4', { view, counts: { likes: 0, dislikes: 0 } });
    const first = deferred<never>();
    const like = react('a4', 'LIKE', () => first.promise);
    const remove = react('a4', null, () => Promise.resolve({ reaction: null, likes: 0, dislikes: 0 }));
    await remove;

    first.reject(new Error('timeout'));
    await expect(like).rejects.toThrow('timeout');
    expect(readArticle('a4')).toEqual({ view, counts: { likes: 0, dislikes: 0 } });
  });

  it('keeps follower counts with the follow state and restores both on failure', async () => {
    const before = { view: { following: false, self: false }, followers: 3 };
    await changeAuthor('u1', { next: () => before, send: () => Promise.resolve(null), settle: () => before });
    const failing = changeAuthor('u1', {
      next: (current) => ({ view: current.view && { ...current.view, following: true }, followers: (current.followers ?? 0) + 1 }),
      send: () => Promise.reject(new Error('rate limited')),
      settle: (_: never, current) => current,
    });
    expect(readAuthor('u1')).toEqual({ view: { following: true, self: false }, followers: 4 });
    await expect(failing).rejects.toThrow('rate limited');
    expect(readAuthor('u1')).toEqual(before);
  });
});
