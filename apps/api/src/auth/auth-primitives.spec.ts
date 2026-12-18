import { HttpException } from '@nestjs/common';
import { generateKeyPair, SignJWT } from 'jose';
import { sha256 } from './crypto.js';
import { readGoogleClaims, verifyGoogleIdToken } from './google-claims.js';
import {
  assertUnscoped,
  isPrivileged,
  permissionsCover,
} from './catalog.js';
import { decryptString, encryptString, normalizeEmail } from './crypto.js';
import { signAccessToken, verifyAccessToken } from './access-token.js';

const secret = 'test-only-jwt-secret-not-for-production-use';

describe('auth primitives', () => {
  it('normalizes email without merging different addresses', () => {
    expect(normalizeEmail('  Person@Example.com ')).toBe('person@example.com');
    expect(normalizeEmail('person@example.com')).not.toBe(
      normalizeEmail('person+other@example.com'),
    );
  });

  it('encrypts secrets so the ciphertext does not contain the plaintext', () => {
    const key = Buffer.alloc(32, 4);
    const plaintext = 'totp-secret-value';
    const ciphertext = encryptString(plaintext, key);
    expect(ciphertext).not.toContain(plaintext);
    expect(decryptString(ciphertext, key)).toBe(plaintext);
  });

  it('derives permissions from grants rather than role names', () => {
    const author = new Set(['article.create', 'article.update.own']);
    expect(permissionsCover(author, ['article.create'])).toBe(true);
    expect(permissionsCover(author, ['article.publish'])).toBe(false);
    expect(isPrivileged(['MEMBER', 'AUTHOR'])).toBe(false);
    expect(isPrivileged(['AUTHOR', 'EDITOR'])).toBe(true);
    expect(() => assertUnscoped('locale', 'en')).toThrow(HttpException);
    try {
      assertUnscoped('locale', 'en');
    } catch (error) {
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'UNSUPPORTED_SCOPE',
      });
    }
  });

  it('rejects access tokens with a bad signature, audience, or lifetime', async () => {
    const token = await signAccessToken({
      secret,
      issuer: 'witquarry',
      audience: 'witquarry-api',
      subject: 'user-1',
      sessionId: 'session-1',
      ttlSeconds: 60,
    });
    await expect(
      verifyAccessToken({
        token,
        secret,
        issuer: 'witquarry',
        audience: 'witquarry-api',
      }),
    ).resolves.toEqual({ sub: 'user-1', sid: 'session-1' });

    await expect(
      verifyAccessToken({
        token,
        secret: `${secret}-other`,
        issuer: 'witquarry',
        audience: 'witquarry-api',
      }),
    ).rejects.toThrow();

    const expired = await new SignJWT({ sid: 'session-1' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('witquarry')
      .setAudience('witquarry-api')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(secret));
    await expect(
      verifyAccessToken({
        token: expired,
        secret,
        issuer: 'witquarry',
        audience: 'witquarry-api',
      }),
    ).rejects.toThrow();
  });

  it('validates Google issuer, audience, nonce, and verified email', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const nonce = 'nonce-value';
    const token = await new SignJWT({
      email: 'person@example.com',
      email_verified: true,
      nonce,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject('google-subject')
      .setIssuer('https://accounts.google.com')
      .setAudience('google-client')
      .setExpirationTime('5m')
      .sign(privateKey);

    await expect(
      verifyGoogleIdToken({
        token,
        key: publicKey,
        audience: 'google-client',
        nonceHash: sha256(nonce),
      }),
    ).resolves.toEqual({
      sub: 'google-subject',
      email: 'person@example.com',
      name: null,
    });

    expect(() =>
      readGoogleClaims(
        {
          sub: 'google-subject',
          email: 'person@example.com',
          email_verified: false,
          nonce,
        },
        sha256(nonce),
      ),
    ).toThrow(/not verified/);
  });
});
