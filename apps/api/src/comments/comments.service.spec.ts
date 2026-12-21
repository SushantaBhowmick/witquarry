import { describe, expect, it } from 'vitest';
import { normalizeCommentBody, normalizeDisplayName } from './comments.service.js';
import { COMMENT_MAX_LENGTH } from './dto.js';

describe('comments normalization helpers', () => {
  it('preserves meaningful line breaks and collapses excessive blank lines', () => {
    expect(normalizeCommentBody('  Line one\r\n\r\n\r\n\r\nLine two  ')).toBe('Line one\n\nLine two');
  });

  it('rejects empty or whitespace-only comments', () => {
    expect(() => normalizeCommentBody('   \n\t  ')).toThrow();
  });

  it('rejects comments exceeding maximum length', () => {
    expect(() => normalizeCommentBody('a'.repeat(COMMENT_MAX_LENGTH + 1))).toThrow();
    expect(normalizeCommentBody('a'.repeat(COMMENT_MAX_LENGTH))).toHaveLength(COMMENT_MAX_LENGTH);
  });

  it('normalizes and validates public comment display names', () => {
    expect(normalizeDisplayName('  Ada   Lovelace  ')).toBe('Ada Lovelace');
    expect(() => normalizeDisplayName('A')).toThrow();
    expect(() => normalizeDisplayName('a'.repeat(81))).toThrow();
  });
});
