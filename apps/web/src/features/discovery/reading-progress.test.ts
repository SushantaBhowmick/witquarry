import { describe, expect, it } from 'vitest';
import {
  COMPLETED_PERCENT,
  MIN_DELIBERATE_PERCENT,
  MIN_DWELL_MS,
  PROGRESS_THROTTLE_MS,
  computeArticleProgress,
  computeResumeScrollY,
  isDeliberateRead,
  shouldSendProgress,
} from './reading-progress-logic';

describe('reading-progress-logic', () => {
  it('clamps article progress between 0 and 100', () => {
    expect(computeArticleProgress(400, 2000, 800)).toBe(0);
    expect(computeArticleProgress(-1800, 2000, 800)).toBe(100);
    const mid = computeArticleProgress(-600, 2000, 800);
    expect(mid).toBeGreaterThan(20);
    expect(mid).toBeLessThan(80);
  });

  it('requires both dwell time and scroll threshold for deliberate reading', () => {
    expect(isDeliberateRead(MIN_DWELL_MS - 100, 20)).toBe(false);
    expect(isDeliberateRead(MIN_DWELL_MS + 100, MIN_DELIBERATE_PERCENT - 1)).toBe(false);
    expect(isDeliberateRead(MIN_DWELL_MS, MIN_DELIBERATE_PERCENT)).toBe(true);
  });

  it('throttles progress updates unless delta, interval, completion, or force applies', () => {
    expect(
      shouldSendProgress({
        nextPercent: 12,
        lastSentPercent: 10,
        nowMs: 2000,
        lastSentAtMs: 1000,
      }),
    ).toBe(false);

    expect(
      shouldSendProgress({
        nextPercent: 20,
        lastSentPercent: 10,
        nowMs: 2000,
        lastSentAtMs: 1000,
      }),
    ).toBe(true);

    expect(
      shouldSendProgress({
        nextPercent: 12,
        lastSentPercent: 10,
        nowMs: 1000 + PROGRESS_THROTTLE_MS,
        lastSentAtMs: 1000,
      }),
    ).toBe(true);

    expect(
      shouldSendProgress({
        nextPercent: COMPLETED_PERCENT,
        lastSentPercent: 92,
        nowMs: 1500,
        lastSentAtMs: 1000,
      }),
    ).toBe(true);
  });

  it('computes a non-negative resume scroll Y offset', () => {
    expect(computeResumeScrollY(300, 2000, 800, 50)).toBeGreaterThan(300);
    expect(computeResumeScrollY(0, 500, 800, 10)).toBe(0);
  });
});
