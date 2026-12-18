const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const EARLIEST_YEAR = 1900;
// The furthest-ahead timezone (UTC+14) reaches a new calendar day first.
const MAX_ZONE_OFFSET_MS = 14 * 60 * 60 * 1000;

/**
 * Parses a calendar date (YYYY-MM-DD) to UTC midnight for a DATE column.
 * Rejects impossible dates and dates after today in every timezone.
 */
export function parseDateOfBirth(value: unknown, now = new Date()): Date | null {
  const match = typeof value === 'string' ? ISO_DATE.exec(value) : null;
  if (!match) {
    return null;
  }

  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < EARLIEST_YEAR ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  const ahead = new Date(now.getTime() + MAX_ZONE_OFFSET_MS);
  const latest = Date.UTC(ahead.getUTCFullYear(), ahead.getUTCMonth(), ahead.getUTCDate());
  return date.getTime() > latest ? null : date;
}
