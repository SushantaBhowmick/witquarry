'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordRuleFailures,
  type PasswordRuleKey,
} from '@/lib/auth/password-policy';
import { FormField } from '@/components/ui/form-field';
import { PasswordInput } from '@/components/ui/password-input';

export function NewPasswordField({
  id = 'password',
  label,
  value,
  onChange,
  autoComplete = 'new-password',
}: {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
}) {
  const t = useTranslations('auth');
  const [touched, setTouched] = useState(false);
  const failures = useMemo(() => passwordRuleFailures(value), [value]);
  const shouldShow = touched || value.length > 0;
  const error =
    shouldShow && failures.length > 0
      ? failures.map((key) => ruleMessage(t, key)).join(' ')
      : undefined;

  return (
    <FormField
      id={id}
      label={label ?? t('password')}
      hint={error ? undefined : t('passwordHint')}
      error={error}
    >
      <PasswordInput
        id={id}
        autoComplete={autoComplete}
        required
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        value={value}
        aria-invalid={Boolean(error)}
        onBlur={() => setTouched(true)}
        onChange={(event) => onChange(event.target.value)}
      />
    </FormField>
  );
}

function ruleMessage(
  t: ReturnType<typeof useTranslations<'auth'>>,
  key: PasswordRuleKey,
): string {
  switch (key) {
    case 'min':
      return t('passwordRuleMin');
    case 'upper':
      return t('passwordRuleUpper');
    case 'lower':
      return t('passwordRuleLower');
    case 'number':
      return t('passwordRuleNumber');
    case 'special':
      return t('passwordRuleSpecial');
  }
}
