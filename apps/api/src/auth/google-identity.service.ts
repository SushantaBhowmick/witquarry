import { Injectable } from '@nestjs/common';
import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import { verifyGoogleIdToken } from './google-claims.js';
import { authError } from './http.js';

export type GoogleProfile = {
  sub: string;
  email: string;
  name: string | null;
};

@Injectable()
export class GoogleIdentityService {
  private readonly jwks: JWTVerifyGetKey = createRemoteJWKSet(
    new URL('https://www.googleapis.com/oauth2/v3/certs'),
  );

  async exchange(input: {
    code: string;
    verifier: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  }): Promise<string> {
    const body = new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: input.verifier,
    });
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) {
      throw authError(401, 'OAUTH_FAILED', 'Google sign-in could not be completed');
    }

    const payload = (await response.json()) as { id_token?: unknown };
    if (typeof payload.id_token !== 'string') {
      throw authError(401, 'OAUTH_FAILED', 'Google sign-in could not be completed');
    }

    return payload.id_token;
  }

  verify(
    idToken: string,
    audience: string,
    nonceHash: string,
  ): Promise<GoogleProfile> {
    return verifyGoogleIdToken({
      token: idToken,
      key: this.jwks,
      audience,
      nonceHash,
    });
  }
}
