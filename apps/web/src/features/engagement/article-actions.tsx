'use client';

import { Bookmark, BookmarkCheck, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, type ReactNode } from 'react';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { ShareActions } from '@/features/public/reading-tools';
import { cn } from '@/lib/utils';
import { setReaction, type ReactionCounts, type ReactionType } from './api';
import { useBookmarkToggle } from './card-bookmark';
import { useEngagementViewer, useSignInPrompt } from './sign-in-prompt';
import { changeArticle, shiftCounts, toggledReaction, useArticleEntry } from './store';

/** Shared look for the engagement toggles: fixed height, pressed state from the design tokens. */
export function toggleClass(pressed: boolean) {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    'aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-busy:cursor-progress',
    '[&_svg]:size-4 [&_svg]:shrink-0',
    pressed ? 'bg-primary-soft text-primary hover:bg-primary/15' : 'text-muted hover:bg-surface-muted hover:text-foreground',
  );
}

/**
 * Like, dislike and save for one article, plus the existing share actions. Counts start from
 * the public page and are shared with every other copy of this bar on the page.
 */
export function ArticleActions({
  articleId,
  counts: initialCounts,
  share,
  className,
}: {
  articleId: string;
  counts: ReactionCounts;
  share?: { url: string; title: string };
  className?: string;
}) {
  const t = useTranslations('engagement');
  const errorMessage = useApiErrorMessage();
  const { ready, userId } = useEngagementViewer();
  const { prompt, dialog } = useSignInPrompt();
  const entry = useArticleEntry(articleId, userId);
  const view = userId ? entry?.view : undefined;
  const counts = entry?.counts ?? initialCounts;
  // A second click while a request is still out would only race the first one.
  const busy = useRef(false);
  const toggleBookmark = useBookmarkToggle(articleId, { ready, userId, view, prompt });
  const known = Boolean(view);
  const reaction = view?.reaction ?? null;

  const react = async (clicked: ReactionType) => {
    if (!ready) return;
    if (!userId) return prompt('react');
    if (!view || view.own || busy.current) return;
    busy.current = true;
    const to = toggledReaction(view.reaction, clicked);
    try {
      await changeArticle(articleId, {
        next: (current) => ({
          view: current.view && { ...current.view, reaction: to },
          counts: shiftCounts(current.counts ?? initialCounts, current.view?.reaction ?? null, to),
        }),
        send: () => setReaction(articleId, to),
        settle: (state, current) => ({
          view: current.view && { ...current.view, reaction: state.reaction },
          counts: { likes: state.likes, dislikes: state.dislikes },
        }),
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      busy.current = false;
    }
  };

  const ownHint = view?.own ? t('ownArticle') : undefined;
  const waiting = Boolean(userId) && !known;

  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      <Toggle
        pressed={reaction === 'LIKE'}
        disabled={view?.own}
        waiting={waiting}
        title={ownHint}
        label={t('likeLabel', { count: counts.likes })}
        onClick={() => void react('LIKE')}
      >
        <ThumbsUp aria-hidden />
        <span className="tabular-nums">{counts.likes}</span>
      </Toggle>
      <Toggle
        pressed={reaction === 'DISLIKE'}
        disabled={view?.own}
        waiting={waiting}
        title={ownHint}
        label={t('dislikeLabel', { count: counts.dislikes })}
        onClick={() => void react('DISLIKE')}
      >
        <ThumbsDown aria-hidden />
        <span className="tabular-nums">{counts.dislikes}</span>
      </Toggle>
      <Toggle
        pressed={Boolean(view?.bookmarked)}
        waiting={waiting}
        label={view?.bookmarked ? t('savedLabel') : t('saveLabel')}
        onClick={() => void toggleBookmark()}
      >
        {view?.bookmarked ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
        <span className="min-w-[2.75rem] text-left">{view?.bookmarked ? t('savedShort') : t('save')}</span>
      </Toggle>
      {share ? (
        <>
          <span aria-hidden className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <ShareActions url={share.url} title={share.title} />
        </>
      ) : null}
      {dialog}
    </div>
  );
}

function Toggle({
  pressed,
  disabled,
  waiting,
  title,
  label,
  onClick,
  children,
}: {
  pressed: boolean;
  disabled?: boolean;
  waiting: boolean;
  title?: string;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={title ? `${label}. ${title}` : label}
      aria-busy={waiting || undefined}
      aria-disabled={disabled || undefined}
      title={title}
      onClick={onClick}
      className={toggleClass(pressed)}
    >
      {children}
    </button>
  );
}
