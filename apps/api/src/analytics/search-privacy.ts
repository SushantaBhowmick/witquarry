const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/i;
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/;
const CREDENTIAL_PATTERN =
  /\b(password|passwd|pwd|secret|token|api[_-]?key|authorization|bearer|credential|otp|mfa|ssn|cvv)\b/i;
const URL_PATTERN = /https?:\/\/|www\./i;
const LONG_HEX_PATTERN = /\b[a-f0-9]{24,}\b/i;

/**
 * Conservative privacy filter for search-demand analytics.
 * Automatic filtering is not perfect; unclassified queries are excluded.
 */
export function safeSearchDemandTerm(raw: string): string | null {
  const term = raw.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  if (term.length < 2 || term.length > 100) {
    return null;
  }
  if (EMAIL_PATTERN.test(term) || term.includes('@')) {
    return null;
  }
  if (PHONE_PATTERN.test(term)) {
    return null;
  }
  if (CREDENTIAL_PATTERN.test(term) || URL_PATTERN.test(term) || LONG_HEX_PATTERN.test(term)) {
    return null;
  }
  if (/[<>{}[\]\\]/.test(term)) {
    return null;
  }
  return term;
}
