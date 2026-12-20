import { registerDecorator, type ValidationOptions } from 'class-validator';

// Control characters plus bidi overrides/isolates, which can disguise text.
const FORBIDDEN = /[\p{Cc}\u2028\u2029\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;

/** Trims and collapses single-line user text, or returns null when it is unusable. */
export function cleanText(value: unknown, max: number, min = 1): string | null {
  if (typeof value !== 'string' || FORBIDDEN.test(value)) {
    return null;
  }

  const text = value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const length = Array.from(text).length;
  return length < min || length > max ? null : text;
}

export function IsCleanText(
  max: number,
  min = 1,
  options?: ValidationOptions,
): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'isCleanText',
      target: target.constructor,
      propertyName: String(propertyName),
      options,
      validator: {
        validate: (value: unknown) => cleanText(value, max, min) !== null,
      },
    });
  };
}
