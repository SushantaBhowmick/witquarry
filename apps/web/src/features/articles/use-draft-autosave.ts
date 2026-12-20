'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { ArticleDetail, DraftSaveResult } from '@/lib/api/types';
import type { draftPayload } from './article-form';

export const AUTOSAVE_DELAY_MS = 1500;

export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'offline' | 'failed' | 'conflict' | 'invalid';

type Payload = ReturnType<typeof draftPayload>;

type Callbacks = {
  /** Current payload, or null while the form has problems the server would reject. */
  build: () => Payload | null;
  onCreated: (detail: ArticleDetail) => void;
  onSaved: (result: DraftSaveResult) => void;
};

/** A write whose outcome is unknown (network drop or server error after sending). */
type Uncertain = { saveId: string; lockVersion: number; seq: number };

/**
 * Debounced draft saving with one request in flight. Every write is a compare-and-swap on
 * `lockVersion`; a write with an unknown outcome is reconciled against the server (by its
 * save ID) before anything else is sent, so nothing is retried blindly.
 */
export function useDraftAutosave(
  initial: { articleId: string | null; lockVersion: number; savedAt: string | null },
  callbacks: Callbacks,
) {
  const [status, setStatus] = useState<SaveStatus>(initial.articleId ? 'saved' : 'idle');
  const [error, setError] = useState<unknown>(null);
  const [savedAt, setSavedAt] = useState<string | null>(initial.savedAt);

  const articleId = useRef(initial.articleId);
  const lockVersion = useRef(initial.lockVersion);
  const creationKey = useRef<string | null>(null);
  const changeSeq = useRef(0);
  const savedSeq = useRef(0);
  const running = useRef<Promise<unknown> | null>(null);
  const timer = useRef<number | null>(null);
  const uncertain = useRef<Uncertain | null>(null);
  const conflicted = useRef(false);
  /** The server version the open conflict was raised against; "keep mine" may only replace that one. */
  const conflictVersion = useRef<number | null>(null);
  const latest = useRef(callbacks);

  useEffect(() => {
    latest.current = callbacks;
  });

  const isConflicted = useCallback(() => conflicted.current, []);

  const isDirty = useCallback(
    () => changeSeq.current !== savedSeq.current || running.current !== null || conflicted.current,
    [],
  );

  /** Runs `task` after any in-flight request, so requests never overlap. */
  const exclusive = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    while (running.current) {
      await running.current.catch(() => undefined);
    }
    const promise = task();
    running.current = promise;
    try {
      return await promise;
    } finally {
      if (running.current === promise) {
        running.current = null;
      }
    }
  }, []);

  const unreachable = useCallback(() => {
    setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'failed');
  }, []);

  const conflict = useCallback(async (serverVersion?: number) => {
    conflicted.current = true;
    uncertain.current = null;
    conflictVersion.current = serverVersion ?? null;
    setStatus('conflict');
    if (serverVersion === undefined && articleId.current) {
      try {
        const detail = await apiRequest<ArticleDetail>(`/creator/articles/${articleId.current}`);
        conflictVersion.current ??= detail.draft.lockVersion;
      } catch {
        // "Keep mine" reads the version itself when this lookup fails.
      }
    }
  }, []);

  const settle = useCallback((updatedAt: string) => {
    setSavedAt(updatedAt);
    setError(null);
    setStatus(changeSeq.current === savedSeq.current ? 'saved' : 'unsaved');
  }, []);

  /** Resolves an uncertain write; false when the server can't be reached or another save won. */
  const reconcile = useCallback(async (): Promise<boolean> => {
    const pending = uncertain.current;
    if (!pending || !articleId.current) {
      return true;
    }
    try {
      const detail = await apiRequest<ArticleDetail>(`/creator/articles/${articleId.current}`);
      uncertain.current = null;
      if (detail.draft.lastSaveId === pending.saveId) {
        lockVersion.current = detail.draft.lockVersion;
        savedSeq.current = Math.max(savedSeq.current, pending.seq);
        settle(detail.draft.updatedAt);
        return true;
      }
      if (detail.draft.lockVersion === pending.lockVersion) {
        return true;
      }
      await conflict(detail.draft.lockVersion);
      return false;
    } catch {
      unreachable();
      return false;
    }
  }, [conflict, settle, unreachable]);

  const save = useCallback(async (): Promise<boolean> => {
    const attempt = async (allowAuthRetry: boolean): Promise<boolean> => {
      if (conflicted.current || !(await reconcile())) {
        return false;
      }
      if (articleId.current && changeSeq.current === savedSeq.current) {
        setStatus('saved');
        return true;
      }
      const payload = latest.current.build();
      if (!payload) {
        setStatus('invalid');
        return false;
      }
      if (!navigator.onLine) {
        setStatus('offline');
        return false;
      }
      const seq = changeSeq.current;
      const saveId = crypto.randomUUID();
      setStatus('saving');
      try {
        if (!articleId.current) {
          // Creation is idempotent per key, so retrying it is always safe.
          creationKey.current ??= crypto.randomUUID();
          const detail = await apiRequest<ArticleDetail>('/creator/articles', {
            method: 'POST',
            body: { ...payload, creationKey: creationKey.current, saveId },
            csrf: true,
          });
          articleId.current = detail.id;
          lockVersion.current = detail.draft.lockVersion;
          // A repeated key returns the first draft, which may predate this payload.
          if (detail.draft.lastSaveId === saveId) {
            savedSeq.current = seq;
          }
          latest.current.onCreated(detail);
          settle(detail.draft.updatedAt);
        } else {
          const expected = lockVersion.current;
          uncertain.current = { saveId, lockVersion: expected, seq };
          const result = await apiRequest<DraftSaveResult>(`/creator/articles/${articleId.current}/draft`, {
            method: 'PUT',
            body: { ...payload, lockVersion: expected, saveId },
            csrf: true,
          });
          uncertain.current = null;
          lockVersion.current = result.lockVersion;
          savedSeq.current = seq;
          latest.current.onSaved(result);
          settle(result.updatedAt);
        }
        return changeSeq.current === savedSeq.current;
      } catch (err) {
        if (!isApiError(err) || err.status === 0 || err.status >= 500) {
          // The write may or may not have landed; `uncertain` stays set for reconciliation.
          unreachable();
          return false;
        }
        uncertain.current = null;
        if (err.status === 409 && err.code === 'DRAFT_VERSION_CONFLICT') {
          await conflict();
          return false;
        }
        if (err.status === 401 && allowAuthRetry) {
          // A rejected write never applied. Reads refresh an expired session, then retry once.
          try {
            await apiRequest('/authors/me');
            return await attempt(false);
          } catch {
            // Falls through to the failure state below.
          }
        }
        setError(err);
        setStatus('failed');
        return false;
      }
    };
    return attempt(true);
  }, [conflict, reconcile, settle, unreachable]);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    return exclusive(() => save());
  }, [exclusive, save]);

  const markChanged = useCallback(() => {
    changeSeq.current += 1;
    if (conflicted.current) {
      return;
    }
    if (!running.current) {
      setStatus('unsaved');
    }
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
    }
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void flush();
    }, AUTOSAVE_DELAY_MS);
  }, [flush]);

  /**
   * Accepts a server draft as the new baseline (after loading the latest version or
   * restoring a revision). Local unsaved changes are discarded by the caller.
   */
  const adopt = useCallback((detail: ArticleDetail) => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    articleId.current = detail.id;
    lockVersion.current = detail.draft.lockVersion;
    savedSeq.current = changeSeq.current;
    uncertain.current = null;
    conflicted.current = false;
    conflictVersion.current = null;
    setError(null);
    setSavedAt(detail.draft.updatedAt);
    setStatus('saved');
  }, []);

  /**
   * Resolves a conflict by saving local work over the version the conflict was raised against.
   * If the draft changed again since then, the compare-and-swap fails and a new conflict opens.
   */
  const overwrite = useCallback(async (): Promise<boolean> => {
    if (!articleId.current) {
      return false;
    }
    try {
      const known =
        conflictVersion.current ??
        (await apiRequest<ArticleDetail>(`/creator/articles/${articleId.current}`)).draft.lockVersion;
      lockVersion.current = known;
      conflicted.current = false;
      conflictVersion.current = null;
      changeSeq.current += 1;
      return await flush();
    } catch (err) {
      setError(err);
      return false;
    }
  }, [flush]);

  /** Runs a versioned server action (checkpoint, restore) after saving pending changes. */
  const runVersioned = useCallback(
    async <T,>(action: (id: string, version: number) => Promise<T>): Promise<T | null> => {
      if (!(await flush()) || !articleId.current) {
        return null;
      }
      const id = articleId.current;
      return exclusive(async () => {
        try {
          return await action(id, lockVersion.current);
        } catch (err) {
          if (isApiError(err) && err.code === 'DRAFT_VERSION_CONFLICT') {
            await conflict();
            return null;
          }
          throw err;
        }
      });
    },
    [conflict, exclusive, flush],
  );

  useEffect(() => {
    const online = () => {
      if (!conflicted.current && changeSeq.current !== savedSeq.current) {
        void flush();
      }
    };
    const offline = () => {
      if (changeSeq.current !== savedSeq.current && !conflicted.current) {
        setStatus('offline');
      }
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (isDirty()) {
        event.preventDefault();
      }
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      window.removeEventListener('beforeunload', beforeUnload);
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
    };
  }, [flush, isDirty]);

  return {
    status,
    error,
    savedAt,
    articleId,
    lockVersion,
    markChanged,
    flush,
    adopt,
    overwrite,
    runVersioned,
    isDirty,
    isConflicted,
  };
}
