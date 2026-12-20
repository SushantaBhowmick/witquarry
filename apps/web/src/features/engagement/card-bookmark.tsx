'use client';

import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { toast } from 'sonner';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { cn } from '@/lib/utils';
import { setBookmark } from './api';
import { useEngagementViewer, useSignInPrompt, type PromptReason } from './sign-in-prompt';
import { changeArticle, useArticleEntry, type ArticleView } from './store';

/** Save or unsave one article; shared by the article bar and the card toggle. */
export function useBookmarkToggle(
  articleId: string,
  { ready, userId, view, prompt }: { ready: boolean; userId: string | null | undefined; view: ArticleView | undefined; prompt: (reason: PromptReason) => void },
) {
  const t = useTranslations('engagement');
  const errorMessage = useApiErrorMessage();
  const busy = useRef(false);
  return async () => {
    if (!ready) return;
    if (!userId) return prompt('save');
    if (!view || busy.current) return;
    busy.current = true;
    const to = !view.bookmarked;
    try {
      const result = await changeArticle(articleId, {
        next: (current) => ({ ...current, view: current.view && { ...current.view, bookmarked: to } }),
        send: () => setBookmark(articleId, to),
        settle: (state, current) => ({ ...current, view: current.view && { ...current.view, bookmarked: state.bookmarked } }),
      });
      if (result) toast.success(result.bookmarked ? t('saved') : t('unsaved'));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      busy.current = false;
    }
  };
}

/** An icon-only save toggle placed beside (never inside) a card's links. */
export function CardBookmark({ articleId, title, className }: { articleId: string; title: string; className?: string }) {
  const t = useTranslations('engagement');
  const { ready, userId } = useEngagementViewer();
  const { prompt, dialog } = useSignInPrompt();
  const view = useArticleEntry(articleId, userId)?.view;
  const toggle = useBookmarkToggle(articleId, { ready, userId, view, prompt });
  const saved = Boolean(userId && view?.bookmarked);

  return (
    <>
      <button
        type="button"
        aria-pressed={saved}
        aria-label={saved ? t('savedTitle', { title }) : t('saveTitle', { title })}
        aria-busy={(Boolean(userId) && !view) || undefined}
        title={saved ? t('savedShort') : t('save')}
        onClick={() => void toggle()}
        className={cn(
          'inline-flex size-8 shrink-0 items-center justify-center rounded-md transition-colors [&_svg]:size-4',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-busy:cursor-progress',
          saved ? 'text-primary hover:bg-primary-soft' : 'text-subtle hover:bg-surface-muted hover:text-foreground',
          className,
        )}
      >
        {saved ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
      </button>
      {dialog}
    </>
  );
}
