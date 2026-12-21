/**
 * Pure helpers for article reading-progress calculation, deliberate-reading gating,
 * and resume scroll position.
 */

export const MIN_DWELL_MS = 2500;
export const MIN_DELIBERATE_PERCENT = 5;
export const PROGRESS_THROTTLE_MS = 5000;
export const PROGRESS_MIN_DELTA = 8;
export const COMPLETED_PERCENT = 95;

/**
 * Computes reading progress (0..100) for an article body element given its
 * bounding rect top/height and the viewport height.
 */
export function computeArticleProgress(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
): number {
  if (rectHeight <= 0) return 0;
  const scrollable = Math.max(1, rectHeight - viewportHeight * 0.65);
  const scrolled = Math.max(0, -rectTop + viewportHeight * 0.2);
  const raw = Math.round((scrolled / scrollable) * 100);
  return Math.max(0, Math.min(100, raw));
}

/**
 * Returns true once the reader has spent enough dwell time and scrolled past
 * the initial deliberate-reading threshold.
 */
export function isDeliberateRead(elapsedMs: number, progressPercent: number): boolean {
  return elapsedMs >= MIN_DWELL_MS && progressPercent >= MIN_DELIBERATE_PERCENT;
}

/**
 * Decides whether a new progress update should be sent to the API.
 */
export function shouldSendProgress(input: {
  nextPercent: number;
  lastSentPercent: number;
  nowMs: number;
  lastSentAtMs: number;
  force?: boolean;
}): boolean {
  if (input.nextPercent <= input.lastSentPercent) return false;
  if (input.force) return true;
  if (input.nextPercent >= COMPLETED_PERCENT && input.lastSentPercent < COMPLETED_PERCENT) {
    return true;
  }
  const delta = input.nextPercent - input.lastSentPercent;
  const elapsed = input.nowMs - input.lastSentAtMs;
  return elapsed >= PROGRESS_THROTTLE_MS || delta >= PROGRESS_MIN_DELTA;
}

/**
 * Computes the document Y scroll offset to resume near a saved reading percentage.
 */
export function computeResumeScrollY(
  bodyTopDocY: number,
  bodyHeight: number,
  viewportHeight: number,
  savedPercent: number,
): number {
  const clamped = Math.max(0, Math.min(94, savedPercent));
  const scrollable = Math.max(0, bodyHeight - viewportHeight * 0.65);
  const target = bodyTopDocY + (scrollable * clamped) / 100 - viewportHeight * 0.2;
  return Math.max(0, Math.round(target));
}
