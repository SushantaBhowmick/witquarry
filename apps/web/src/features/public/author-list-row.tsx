'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { PublicAuthorSummary } from '@/lib/public/types';
import { Avatar } from '@/components/ui/avatar';
import { FollowButton, FollowerCount } from '@/features/engagement/follow-button';
import { authorHref } from './article-cards';

/** One author on the discovery list: profile link plus an inline follow control (not nested in the link). */
export function AuthorListRow({ author }: { author: PublicAuthorSummary }) {
  const t = useTranslations('public');
  return (
    <li>
      <div className="flex items-start gap-4 py-7 sm:gap-5">
        <Link href={authorHref(author.username)} className="group flex min-w-0 flex-1 items-start gap-4 no-underline sm:gap-5">
          <Avatar name={author.displayName} src={author.avatarUrl} size="xl" />
          <span className="min-w-0">
            <span className="block font-serif text-[1.5rem] leading-tight tracking-tight text-foreground group-hover:text-primary">
              {author.displayName}
            </span>
            <span className="mt-1 flex flex-wrap gap-x-2 text-[0.8125rem] text-muted">
              <span>@{author.username}</span>
              <span aria-hidden>·</span>
              <span>{t('articleCount', { count: author.articleCount })}</span>
              <span aria-hidden>·</span>
              <FollowerCount authorId={author.id} initial={author.followerCount} />
            </span>
            {author.bio ? (
              <span className="mt-2 line-clamp-3 block text-[0.9375rem] leading-7 text-muted">{author.bio}</span>
            ) : null}
          </span>
        </Link>
        <FollowButton
          authorId={author.id}
          name={author.displayName}
          followers={author.followerCount}
          className="mt-1 shrink-0"
        />
      </div>
    </li>
  );
}