import { jwtVerify, SignJWT, type JWTPayload } from 'jose';

export type AccessClaims = {
  sub: string;
  sid: string;
};

export async function signAccessToken(input: {
  secret: string;
  issuer: string;
  audience: string;
  subject: string;
  sessionId: string;
  ttlSeconds: number;
}): Promise<string> {
  return new SignJWT({ sid: input.sessionId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(input.subject)
    .setIssuer(input.issuer)
    .setAudience(input.audience)
    .setIssuedAt()
    .setExpirationTime(`${input.ttlSeconds}s`)
    .sign(secretKey(input.secret));
}

export async function verifyAccessToken(input: {
  token: string;
  secret: string;
  issuer: string;
  audience: string;
}): Promise<AccessClaims> {
  const { payload, protectedHeader } = await jwtVerify(
    input.token,
    secretKey(input.secret),
    {
      algorithms: ['HS256'],
      issuer: input.issuer,
      audience: input.audience,
    },
  );

  if (protectedHeader.alg !== 'HS256' || !isAccessClaims(payload)) {
    throw new Error('Access token was rejected');
  }

  return { sub: payload.sub, sid: payload.sid };
}

function isAccessClaims(
  payload: JWTPayload,
): payload is JWTPayload & AccessClaims {
  return (
    typeof payload.sub === 'string' &&
    payload.sub.length > 0 &&
    typeof payload.sid === 'string' &&
    payload.sid.length > 0
  );
}

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}
