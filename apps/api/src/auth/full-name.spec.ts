import { normalizeFullName } from './full-name.js';

describe('normalizeFullName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeFullName('  Ada    Lovelace  ')).toBe('Ada Lovelace');
  });

  it('accepts names in any script, including one-character names', () => {
    for (const name of ['李', 'José Ñúñez', 'Сергей Иванов', 'सुशांत', 'محمد علي', "O'Brien-Smith"]) {
      expect(normalizeFullName(name)).toBe(name.normalize('NFC'));
    }
  });

  it('normalizes composed characters to NFC', () => {
    expect(normalizeFullName('Jose\u0301')).toBe('José');
  });

  it('rejects control characters, bidi overrides, and empty or letterless input', () => {
    for (const value of ['Ada\u0000', 'Ada\nLovelace', 'Ada\u202Eecalevol', '   ', '1234', '---', 42, null]) {
      expect(normalizeFullName(value)).toBeNull();
    }
  });

  it('enforces the 120-character limit by code point', () => {
    expect(normalizeFullName('a'.repeat(120))).toHaveLength(120);
    expect(normalizeFullName('a'.repeat(121))).toBeNull();
    expect(normalizeFullName('李'.repeat(120))).not.toBeNull();
  });
});
