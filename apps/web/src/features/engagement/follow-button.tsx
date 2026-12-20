'use client';

import { Check, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { cn } from '@/lib/utils';
import { setFollow } from './api';
import { useEngagementViewer, useSignInPrompt } from './sign-in-prompt';
import { changeAuthor, useAuthorEntry } from './store';

/** Live follower count for an author; follows made on this page update every copy. */
export function FollowerCount({ authorId, initial, className }: { authorId: string; initial: number; className?: string }) {
  const t = useTranslations('engagement');
  const { userId } = useEngagementViewer();
  const count = useAuthorEntry(authorId, userId)?.followers ?? initial;
  return <span className={cn('tabular-nums', className)}>{t('followers', { count })}</span>;
}

/**
 * Follow or unfollow an author by their stable profile ID. Hidden for the author themselves;
 * guests get the sign-in invitation instead of an action.
 */
export function FollowButton({
  authorId,
  name,
  followers,
  size = 'sm',
  className,
}: {
  authorId: string;
  name: string;
  followers: number;
  size?: 'sm' | 'default';
  className?: string;
}) {
  const t = useTranslations('engagement');
  const errorMessage = useApiErrorMessage();
  const { ready, userId } = useEngagementViewer();
  const { prompt, dialog } = useSignInPrompt();
  const view = useAuthorEntry(authorId, userId)?.view;
  const busy = useRef(false);

  if (userId && view?.self) return null;
  const following = Boolean(userId && view?.following);
  const waiting = Boolean(userId) && !view;

  const toggle = async () => {
    if (!ready) return;
    if (!userId) return prompt('follow');
    if (!view || busy.current) return;
    busy.current = true;
    const to = !view.following;
    try {
      const result = await changeAuthor(authorId, {
        next: (current) => ({
          view: current.view && { ...current.view, following: to },
          followers: Math.max(0, (current.followers ?? followers) + (to ? 1 : -1)),
        }),
        send: () => setFollow(authorId, to),
        settle: (state, current) => ({
          view: current.view && { ...current.view, following: state.following },
          followers: state.followerCount,
        }),
      });
      if (result) toast.success(result.following ? t('nowFollowing', { name }) : t('unfollowed', { name }));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      busy.current = false;
    }
  };

  return (
    <>
      <Button
        type="button"
        size={size}
        variant={following ? 'secondary' : 'primary'}
        aria-pressed={following}
        aria-busy={waiting || undefined}
        aria-label={following ? t('followingLabel', { name }) : t('followLabel', { name })}
        onClick={() => void toggle()}
        className={cn('min-w-[6.5rem]', className)}
      >
        {following ? <Check aria-hidden /> : <Plus aria-hidden />}
        {following ? t('following') : t('follow')}
      </Button>
      {dialog}
    </>
  );
}
