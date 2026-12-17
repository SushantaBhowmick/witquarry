import { redact } from './redact.js';

describe('redact', () => {
  it('removes credentials from URLs and sensitive fields', () => {
    const secret = 'local-password';
    const redacted = redact({
      message: `connect ECONNREFUSED postgresql://app:${secret}@127.0.0.1:5432/witquarry`,
      authorization: 'Bearer access-token',
      cookie: 'session=abc',
      password: secret,
      nested: { databaseUrl: `postgresql://app:${secret}@127.0.0.1/db` },
    });

    const printed = JSON.stringify(redacted);
    expect(printed).not.toContain(secret);
    expect(printed).not.toContain('access-token');
    expect(printed).toContain('postgresql://[redacted]@');
    expect(printed).toContain('[redacted]');
  });
});
