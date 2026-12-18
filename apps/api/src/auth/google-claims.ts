import { jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { sha256 } from './crypto.js';

export type GoogleIdentityClaims = {
  sub: string;
  email: string;
  name: string | null;
};

export async function verifyGoogleIdToken(input: {
  token: string;
  key: Uint8Array | CryptoKey | JWTVerifyGetKey;
  audience: string;
  nonceHash: string;
}): Promise<GoogleIdentityClaims> {
  const { payload } = await jwtVerify(input.token, input.key, {
    algorithms: ['RS256'],
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: input.audience,
  });

  return readGoogleClaims(payload, input.nonceHash);
}

export function readGoogleClaims(
  payload: JWTPayload,
  nonceHash: string,
): GoogleIdentityClaims {
  if (typeof payload.nonce !== 'string' || sha256(payload.nonce) !== nonceHash) {
    throw new Error('Google nonce was not accepted');
  }

  if (payload.email_verified !== true && payload.email_verified !== 'true') {
    throw new Error('Google email is not verified');
  }

  if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
    throw new Error('Google subject is missing');
  }

  if (typeof payload.email !== 'string' || !payload.email.includes('@')) {
    throw new Error('Google email is missing');
  }

  return {
    sub: payload.sub,
    email: payload.email,
    name: typeof payload.name === 'string' ? payload.name : null,
  };
}
