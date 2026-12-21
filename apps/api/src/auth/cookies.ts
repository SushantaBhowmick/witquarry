import type { CookieOptions, Request, Response } from 'express';

export const ACCESS_COOKIE = 'wq_access';
export const REFRESH_COOKIE = 'wq_refresh';
export const MFA_COOKIE = 'wq_mfa';
export const OAUTH_COOKIE = 'wq_oauth';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
export const OAUTH_COOKIE_PATH = '/api/v1/auth/google';

type CookieFlags = {
  secure: boolean;
};

function baseOptions(secure: boolean, path: string, maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path,
    maxAge: maxAgeMs,
  };
}

export function writeAuthCookies(
  response: Response,
  input: {
    accessToken: string;
    refreshToken: string;
    accessTtlSeconds: number;
    refreshTtlSeconds: number;
    secure: boolean;
  },
): void {
  response.cookie(
    ACCESS_COOKIE,
    input.accessToken,
    baseOptions(input.secure, '/', input.accessTtlSeconds * 1000),
  );
  response.cookie(
    REFRESH_COOKIE,
    input.refreshToken,
    baseOptions(
      input.secure,
      REFRESH_COOKIE_PATH,
      input.refreshTtlSeconds * 1000,
    ),
  );
  response.clearCookie(MFA_COOKIE, clearOptions(input.secure, REFRESH_COOKIE_PATH));
}

export function writeMfaCookie(
  response: Response,
  token: string,
  flags: CookieFlags,
): void {
  clearAuthCookies(response, flags.secure);
  response.cookie(
    MFA_COOKIE,
    token,
    baseOptions(flags.secure, REFRESH_COOKIE_PATH, 10 * 60 * 1000),
  );
}

export function clearAuthCookies(response: Response, secure: boolean): void {
  response.clearCookie(ACCESS_COOKIE, clearOptions(secure, '/'));
  response.clearCookie(
    REFRESH_COOKIE,
    clearOptions(secure, REFRESH_COOKIE_PATH),
  );
}

export function clearMfaCookie(response: Response, secure: boolean): void {
  response.clearCookie(MFA_COOKIE, clearOptions(secure, REFRESH_COOKIE_PATH));
}

export function writeOAuthCookie(
  response: Response,
  state: string,
  secure: boolean,
): void {
  response.cookie(
    OAUTH_COOKIE,
    state,
    baseOptions(secure, OAUTH_COOKIE_PATH, 10 * 60 * 1000),
  );
}

export function clearOAuthCookie(response: Response, secure: boolean): void {
  response.clearCookie(OAUTH_COOKIE, clearOptions(secure, OAUTH_COOKIE_PATH));
}

function clearOptions(secure: boolean, path: string): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path,
  };
}

export function readCookie(
  request: Request,
  name: string,
): string | undefined {
  const header = request.headers.cookie;
  if (!header) {
    return undefined;
  }

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }

    const key = part.slice(0, separator).trim();
    if (key !== name) {
      continue;
    }

    const raw = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return undefined;
    }
  }

  return undefined;
}
