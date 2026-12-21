import { formatLogEntry, SERVICE_NAME } from './logging.js';

describe('formatLogEntry', () => {
  const entry = {
    timestamp: '2026-12-17T17:40:00.000Z',
    level: 'error' as const,
    service: SERVICE_NAME,
    environment: 'production' as const,
    message: 'Unhandled exception',
    requestId: 'b6c2e4a0-1f3d-4a5b-8c7d-123456789abc',
    errorCode: 'INTERNAL_ERROR',
    stack: 'Error: postgresql://app:local-password@127.0.0.1:5432/witquarry',
  } as const;

  it('writes structured production logs without secrets', () => {
    const line = formatLogEntry(entry, 'production');
    expect(line.startsWith('{')).toBe(true);
    expect(JSON.parse(line)).toMatchObject({
      timestamp: entry.timestamp,
      level: 'error',
      service: SERVICE_NAME,
      requestId: entry.requestId,
      errorCode: 'INTERNAL_ERROR',
    });
    expect(line).not.toContain('local-password');
  });

  it('writes a readable development line', () => {
    const line = formatLogEntry(
      { ...entry, environment: 'development' },
      'development',
    );
    expect(line).toContain(
      '2026-12-17T17:40:00.000Z ERROR witquarry-api env=development',
    );
    expect(line).toContain('requestId=b6c2e4a0-1f3d-4a5b-8c7d-123456789abc');
    expect(line).not.toContain('local-password');
  });
});
