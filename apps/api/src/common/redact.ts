const SENSITIVE_KEY =
  /password|passwd|token|secret|authorization|cookie|databaseurl|credential|connectionstring|dateofbirth|birth/i;
const URL_USERINFO = /([a-z][a-z0-9+.-]*:\/\/)[^\s/]*:[^\s@]*@/gi;

export function redact(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(URL_USERINFO, '$1[redacted]@');
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item));
  }

  if (value instanceof Error) {
    return { name: value.name };
  }

  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      output[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redact(nested);
    }
    return output;
  }

  return value;
}
