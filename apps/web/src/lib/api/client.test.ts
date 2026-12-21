import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, clearClientAuthState } from './client';
import { ApiError } from './errors';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('apiRequest 401 refresh behavior', () => {
  afterEach(() => {
    clearClientAuthState();
    vi.restoreAllMocks();
  });

  it('refreshes session and retries once on 401 for authenticated PATCH mutations', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. Initial CSRF token
      .mockResolvedValueOnce(jsonResponse(200, { data: { csrfToken: 'csrf-1' } }))
      // 2. Initial PATCH gets 401 (expired access token)
      .mockResolvedValueOnce(
        jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication is required', requestId: 'r1' } }),
      )
      // 3. refreshSession fetches fresh CSRF token
      .mockResolvedValueOnce(jsonResponse(200, { data: { csrfToken: 'csrf-2' } }))
      // 4. refreshSession calls /auth/refresh
      .mockResolvedValueOnce(jsonResponse(200, { data: { status: 'ok' } }))
      // 5. Retried PATCH succeeds
      .mockResolvedValueOnce(jsonResponse(200, { data: { id: 'a1', commentsEnabled: false } }));

    vi.stubGlobal('fetch', fetchMock);

    const result = await apiRequest<{ id: string; commentsEnabled: boolean }>(
      '/admin/moderation/articles/a1/comments',
      { method: 'PATCH', body: { enabled: false, reason: 'Testing' }, csrf: true },
    );

    expect(result).toEqual({ id: 'a1', commentsEnabled: false });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock.mock.calls[3]?.[0]).toBe('/api/v1/auth/refresh');
    expect(fetchMock.mock.calls[4]?.[0]).toBe('/api/v1/admin/moderation/articles/a1/comments');
  });

  it('does not refresh or retry on 403 FORBIDDEN', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, { data: { csrfToken: 'csrf-1' } }))
      .mockResolvedValueOnce(
        jsonResponse(403, { error: { code: 'FORBIDDEN', message: 'Permission denied', requestId: 'r2' } }),
      );

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiRequest('/admin/moderation/articles/a1/comments', {
        method: 'PATCH',
        body: { enabled: false, reason: 'Testing' },
        csrf: true,
      }),
    ).rejects.toThrow(ApiError);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws 401 UNAUTHORIZED when refresh fails for unauthenticated users', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, { data: { csrfToken: 'csrf-1' } }))
      .mockResolvedValueOnce(
        jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication is required', requestId: 'r3' } }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { data: { csrfToken: 'csrf-2' } }))
      .mockResolvedValueOnce(
        jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'No refresh session', requestId: 'r4' } }),
      );

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiRequest('/admin/moderation/articles/a1/comments', {
        method: 'PATCH',
        body: { enabled: false, reason: 'Testing' },
        csrf: true,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  });
});
