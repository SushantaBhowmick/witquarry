import { registerDecorator, type ValidationOptions } from 'class-validator';

export const FULL_NAME_MAX_LENGTH = 120;

// Control characters plus bidi overrides/isolates, which can disguise a name.
const FORBIDDEN = /[\p{Cc}\u2028\u2029\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
const HAS_LETTER = /[\p{L}\p{M}]/u;

/** Trims and normalizes a personal name, or returns null when it is unusable. */
export function normalizeFullName(value: unknown): string | null {
  if (typeof value !== 'string' || FORBIDDEN.test(value)) {
    return null;
  }

  const name = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const length = Array.from(name).length;
  if (length < 1 || length > FULL_NAME_MAX_LENGTH || !HAS_LETTER.test(name)) {
    return null;
  }

  return name;
}

export function IsFullName(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'isFullName',
      target: target.constructor,
      propertyName: String(propertyName),
      options,
      validator: {
        validate: (value: unknown) => normalizeFullName(value) !== null,
      },
    });
  };
}
