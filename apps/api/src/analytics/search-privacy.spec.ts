import { describe, expect, it } from 'vitest';
import { safeSearchDemandTerm } from './search-privacy.js';
import { issueSearchReceipt, verifySearchReceipt } from './search-receipt.js';

describe('search demand privacy', () => {
  it('keeps ordinary technical queries and excludes sensitive patterns', () => {
    expect(safeSearchDemandTerm('Large Language Models')).toBe('large language models');
    expect(safeSearchDemandTerm('reader@example.com')).toBeNull();
    expect(safeSearchDemandTerm('call 415-555-0100')).toBeNull();
    expect(safeSearchDemandTerm('password reset')).toBeNull();
    expect(safeSearchDemandTerm('https://example.com')).toBeNull();
  });
});

describe('search receipts', () => {
  const secret = 'test-only-jwt-secret-not-for-production-use';

  it('round-trips a signed receipt and rejects tampering or expiry', () => {
    const receipt = issueSearchReceipt(secret, {
      q: 'llm',
      locale: 'en',
      hasResults: true,
      recordable: true,
    });
    expect(verifySearchReceipt(secret, receipt)).toMatchObject({ q: 'llm', hasResults: true });
    expect(verifySearchReceipt(secret, `${receipt}x`)).toBeNull();
    expect(verifySearchReceipt('other-secret-value-not-for-production', receipt)).toBeNull();
    const expired = issueSearchReceipt(
      secret,
      { q: 'llm', locale: 'en', hasResults: false, recordable: true },
      Date.now() - 11 * 60 * 1000,
    );
    expect(verifySearchReceipt(secret, expired)).toBeNull();
  });
});
