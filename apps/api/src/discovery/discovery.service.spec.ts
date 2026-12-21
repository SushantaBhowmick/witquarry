import { describe, expect, it } from 'vitest';
import { RANKING_WEIGHTS, scoreArticleCandidate } from './discovery.service.js';

describe('scoreArticleCandidate', () => {
  const now = new Date('2026-12-21T12:00:00.000Z');
  const base = {
    articleId: 'a1',
    authorId: 'author-1',
    topicIds: ['t1'],
    publishedAt: new Date('2026-12-21T10:00:00.000Z'),
    now,
    interestTopicIds: new Set<string>(),
    followedAuthorIds: new Set<string>(),
    engagedTopicIds: new Set<string>(),
    dislikedArticleIds: new Set<string>(),
    completedArticleIds: new Set<string>(),
    useHistoryPersonalization: false,
  };

  it('boosts matching reading interests up to the configured cap', () => {
    const single = scoreArticleCandidate({ ...base, interestTopicIds: new Set(['t1']) });
    const triple = scoreArticleCandidate({
      ...base,
      topicIds: ['t1', 't2', 't3'],
      interestTopicIds: new Set(['t1', 't2', 't3']),
    });
    expect(single.reason).toBe('interest');
    expect(single.score).toBe(RANKING_WEIGHTS.INTEREST_MATCH_PER_TOPIC + RANKING_WEIGHTS.RECENCY_MAX);
    expect(triple.score).toBe(RANKING_WEIGHTS.INTEREST_MATCH_CAP + RANKING_WEIGHTS.RECENCY_MAX);
  });

  it('boosts followed authors and marks reason as following when dominant', () => {
    const result = scoreArticleCandidate({ ...base, followedAuthorIds: new Set(['author-1']) });
    expect(result.reason).toBe('following');
    expect(result.score).toBe(RANKING_WEIGHTS.FOLLOWED_AUTHOR + RANKING_WEIGHTS.RECENCY_MAX);
  });

  it('downranks disliked articles strongly', () => {
    const liked = scoreArticleCandidate({ ...base, interestTopicIds: new Set(['t1']) });
    const disliked = scoreArticleCandidate({
      ...base,
      interestTopicIds: new Set(['t1']),
      dislikedArticleIds: new Set(['a1']),
    });
    expect(disliked.score).toBe(liked.score + RANKING_WEIGHTS.DISLIKED_PENALTY);
  });

  it('downranks completed articles only when history personalization is enabled', () => {
    const off = scoreArticleCandidate({
      ...base,
      completedArticleIds: new Set(['a1']),
      useHistoryPersonalization: false,
    });
    const on = scoreArticleCandidate({
      ...base,
      completedArticleIds: new Set(['a1']),
      useHistoryPersonalization: true,
    });
    expect(on.score).toBe(off.score + RANKING_WEIGHTS.COMPLETED_PENALTY);
  });
});
