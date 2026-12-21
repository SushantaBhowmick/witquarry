'use client';

import { ApiError } from './errors';
import type { ApiFailure, ApiSuccess } from './types';

const API_PREFIX = '/api/v1';
const CSRF_HEADER = 'x-csrf-token';
const REFRESH_LOCK = 'witquarry-auth-refresh';
const AUTH_CHANNEL = 'witquarry-auth';

type RequestOptions = {
  method?: string;
  body?: unknown;
  csrf?: boolean;
  retry?: boolean;
  signal?: AbortSignal;
  /** Return the whole `{ data, meta }` envelope, e.g. for paginated lists. */
  raw?: boolean;
};

let csrfToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;
let authGeneration = 0;

const NO_REFRESH_RETRY_PATHS = new Set([
  '/auth/refresh',
  '/auth/login',
  '/auth/register',
  '/auth/logout',
  '/auth/mfa/verify',
  '/auth/mfa/recover',
  '/auth/verify-email',
  '/auth/reset-password',
  '/auth/forgot-password',
]);

type AuthEvent =
  | { type: 'session-cleared' }
  | { type: 'session-refreshed' };

function authChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') {
    return null;
  }
  return new BroadcastChannel(AUTH_CHANNEL);
}

export function subscribeAuthEvents(
  handler: (event: AuthEvent) => void,
): () => void {
  const channel = authChannel();
  if (!channel) {
    return () => undefined;
  }
  const listener = (message: MessageEvent<AuthEvent>) => {
    handler(message.data);
  };
  channel.addEventListener('message', listener);
  return () => {
    channel.removeEventListener('message', listener);
    channel.close();
  };
}

function publish(event: AuthEvent): void {
  const channel = authChannel();
  if (!channel) return;
  channel.postMessage(event);
  channel.close();
}

/** Drop cached CSRF/session retry state without notifying other tabs. */
export function dropClientAuthState(): void {
  authGeneration += 1;
  csrfToken = null;
}

export function clearClientAuthState(): void {
  dropClientAuthState();
  publish({ type: 'session-cleared' });
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function errorBodyFrom(payload: unknown, response: Response) {
  const failure = payload as ApiFailure | null;
  return (
    failure?.error ?? {
      code: 'GENERIC',
      message: response.statusText || 'Request failed',
      requestId: response.headers.get('x-request-id') ?? 'unknown',
    }
  );
}

export async function ensureCsrf(): Promise<string> {
  if (csrfToken) {
    return csrfToken;
  }
  const result = await apiRequest<{ csrfToken: string }>('/auth/csrf', {
    method: 'GET',
    retry: false,
  });
  csrfToken = result.csrfToken;
  return csrfToken;
}

export async function refreshClientSession(): Promise<boolean> {
  return refreshSession();
}

async function refreshSession(): Promise<boolean> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const run = async (): Promise<boolean> => {
    const startGeneration = authGeneration;
    try {
      csrfToken = null;
      await ensureCsrf();
      if (authGeneration !== startGeneration) {
        return false;
      }
      await apiRequest<{ status: string }>('/auth/refresh', {
        method: 'POST',
        body: {},
        csrf: true,
        retry: false,
      });
      if (authGeneration !== startGeneration) {
        csrfToken = null;
        return false;
      }
      csrfToken = null;
      publish({ type: 'session-refreshed' });
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'REFRESH_REPLAYED') {
        clearClientAuthState();
      }
      return false;
    } finally {
      refreshPromise = null;
    }
  };

  refreshPromise = (async () => {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request(REFRESH_LOCK, () => run());
    }
    return run();
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const startGeneration = authGeneration;
  const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.csrf) {
    headers[CSRF_HEADER] = await ensureCsrf();
  }

  let response: Response;
  try {
    response = await fetch(`${API_PREFIX}${path}`, {
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      signal: options.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, {
      code: 'NETWORK',
      message: 'Network request failed',
      requestId: 'local',
    });
  }

  let payload: unknown;
  if (
    response.status === 401 &&
    options.retry !== false &&
    authGeneration === startGeneration &&
    !NO_REFRESH_RETRY_PATHS.has(path)
  ) {
    payload = await readJson(response);
    const code = errorBodyFrom(payload, response).code;
    // Guard 401s happen before the handler. Handler 401s such as MFA_INVALID already ran.
    if (code === 'UNAUTHORIZED') {
      const refreshed = await refreshSession();
      if (refreshed && authGeneration === startGeneration) {
        return apiRequest<T>(path, { ...options, retry: false });
      }
    }
  } else {
    payload = await readJson(response);
  }

  if (!response.ok) {
    const errorBody = errorBodyFrom(payload, response);
    if (
      errorBody.code === 'CSRF_INVALID' &&
      options.csrf &&
      options.retry !== false &&
      authGeneration === startGeneration
    ) {
      csrfToken = null;
      return apiRequest<T>(path, { ...options, retry: false });
    }
    if (errorBody.code === 'CSRF_INVALID') {
      csrfToken = null;
    }
    if (errorBody.code === 'REFRESH_REPLAYED') {
      clearClientAuthState();
    }
    throw new ApiError(response.status, errorBody);
  }

  if (
    !options.raw &&
    payload &&
    typeof payload === 'object' &&
    'data' in payload
  ) {
    return (payload as ApiSuccess<T>).data;
  }

  return payload as T;
}

type UploadOptions = {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
};

function sendUpload(
  path: string,
  file: File,
  token: string,
  options: UploadOptions,
): Promise<{ status: number; payload: unknown; requestId: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_PREFIX}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader(CSRF_HEADER, token);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        options.onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      let payload: unknown = null;
      try {
        payload = xhr.responseText ? (JSON.parse(xhr.responseText) as unknown) : null;
      } catch {
        payload = null;
      }
      resolve({ status: xhr.status, payload, requestId: xhr.getResponseHeader('x-request-id') });
    };
    xhr.onerror = () => reject(new ApiError(0, { code: 'NETWORK', message: 'Network request failed', requestId: 'local' }));
    xhr.onabort = () => reject(new DOMException('Upload aborted', 'AbortError'));
    options.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

/** Multipart upload with progress reporting; same CSRF and refresh rules as `apiRequest`. */
export async function uploadFile<T>(
  path: string,
  file: File,
  options: UploadOptions = {},
): Promise<T> {
  const startGeneration = authGeneration;
  let result = await sendUpload(path, file, await ensureCsrf(), options);
  const firstError = (result.payload as ApiFailure | null)?.error;
  if (
    result.status === 401 &&
    firstError?.code === 'UNAUTHORIZED' &&
    authGeneration === startGeneration &&
    (await refreshSession()) &&
    authGeneration === startGeneration
  ) {
    options.onProgress?.(0);
    result = await sendUpload(path, file, await ensureCsrf(), options);
  } else if (result.status === 403 && firstError?.code === 'CSRF_INVALID' && authGeneration === startGeneration) {
    csrfToken = null;
    options.onProgress?.(0);
    result = await sendUpload(path, file, await ensureCsrf(), options);
  }
  if (result.status < 200 || result.status >= 300) {
    const failure = result.payload as ApiFailure | null;
    const errorBody = failure?.error ?? {
      code: result.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'GENERIC',
      message: 'Upload failed',
      requestId: result.requestId ?? 'unknown',
    };
    if (errorBody.code === 'CSRF_INVALID') {
      csrfToken = null;
    }
    throw new ApiError(result.status, errorBody);
  }
  const payload = result.payload;
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as ApiSuccess<T>).data;
  }
  return payload as T;
}
