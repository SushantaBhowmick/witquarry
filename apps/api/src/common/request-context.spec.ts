import { resolveRequestId } from './request-context.js';

describe('resolveRequestId', () => {
  it('keeps a valid request id', () => {
    expect(resolveRequestId('B6C2E4A0-1F3D-4A5B-8C7D-123456789ABC')).toBe(
      'b6c2e4a0-1f3d-4a5b-8c7d-123456789abc',
    );
  });

  it('replaces missing, unsafe, or malformed ids', () => {
    expect(resolveRequestId(undefined)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(resolveRequestId('bad\nid')).not.toContain('\n');
    expect(resolveRequestId('not-a-uuid')).not.toBe('not-a-uuid');
  });
});
