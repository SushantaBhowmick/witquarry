export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export type PasswordRuleKey =
  | 'min'
  | 'upper'
  | 'lower'
  | 'number'
  | 'special';

export function passwordRuleFailures(password: string): PasswordRuleKey[] {
  const failures: PasswordRuleKey[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    failures.push('min');
  }
  if (!/[A-Z]/.test(password)) {
    failures.push('upper');
  }
  if (!/[a-z]/.test(password)) {
    failures.push('lower');
  }
  if (!/\d/.test(password)) {
    failures.push('number');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    failures.push('special');
  }
  return failures;
}

export function isPasswordStrong(password: string): boolean {
  return PASSWORD_PATTERN.test(password);
}
