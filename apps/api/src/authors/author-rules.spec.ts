import { parseDateOfBirth } from './date-of-birth.js';
import { normalizeUsername, usernameBase, usernameProblem } from './username.js';

describe('parseDateOfBirth', () => {
  const now = new Date('2026-12-18T10:00:00.000Z');

  it('stores calendar dates at UTC midnight without shifting', () => {
    expect(parseDateOfBirth('2000-02-29', now)?.toISOString()).toBe('2000-02-29T00:00:00.000Z');
  });

  it('rejects impossible, malformed and pre-1900 dates', () => {
    for (const value of ['1999-02-29', '2001-13-01', '2001-00-10', '18-01-2001', '1899-12-31', '', 20010101]) {
      expect(parseDateOfBirth(value, now)).toBeNull();
    }
  });

  it('accepts today in the furthest-ahead timezone but not later', () => {
    expect(parseDateOfBirth('2026-12-18', now)).not.toBeNull();
    expect(parseDateOfBirth('2026-12-19', now)).not.toBeNull();
    expect(parseDateOfBirth('2026-12-20', now)).toBeNull();
  });
});

describe('usernames', () => {
  it('normalizes consistently', () => {
    expect(normalizeUsername('  @Ｍira-Stone ')).toBe('mira-stone');
  });

  it('flags invalid and reserved handles', () => {
    expect(usernameProblem('mira-stone')).toBeNull();
    expect(usernameProblem('ab')).toBe('invalid');
    expect(usernameProblem('-mira')).toBe('invalid');
    expect(usernameProblem('mira--stone')).toBe('invalid');
    expect(usernameProblem('mira_stone')).toBe('invalid');
    expect(usernameProblem('a'.repeat(31))).toBe('invalid');
    expect(usernameProblem('admin')).toBe('reserved');
    expect(usernameProblem('become-author')).toBe('reserved');
  });

  it('suggests an ASCII base from the name, then the email', () => {
    expect(usernameBase('José Ñúñez', 'x@example.com')).toBe('jose-nunez');
    expect(usernameBase('李', 'writer.one@example.com')).toBe('writer-one');
    expect(usernameBase(null, 'ab@example.com')).toBe('author');
  });
});
