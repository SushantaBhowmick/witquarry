import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SEARCH_RECEIPT_TTL_SECONDS = 10 * 60;
const PURPOSE = 'search-receipt.v1';

export type SearchReceiptPayload = {
  q: string;
  locale: string;
  hasResults: boolean;
  recordable: boolean;
  exp: number;
  nonce: string;
};

function encode(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function decode(value: string): string {
  return Buffer.from(value, 'base64url').toString('utf8');
}

function sign(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(`${PURPOSE}.${payload}`).digest('base64url');
}

function signaturesEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

export function issueSearchReceipt(
  secret: string,
  input: Omit<SearchReceiptPayload, 'exp' | 'nonce'>,
  now = Date.now(),
): string {
  const payload: SearchReceiptPayload = {
    ...input,
    exp: Math.floor(now / 1000) + SEARCH_RECEIPT_TTL_SECONDS,
    nonce: randomBytes(16).toString('hex'),
  };
  const encoded = encode(JSON.stringify(payload));
  return `${encoded}.${sign(secret, encoded)}`;
}

export function verifySearchReceipt(
  secret: string,
  receipt: string,
  now = Date.now(),
): SearchReceiptPayload | null {
  const parts = receipt.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }
  const [encoded, signature] = parts;
  if (!signaturesEqual(signature, sign(secret, encoded))) {
    return null;
  }
  try {
    const parsed = JSON.parse(decode(encoded)) as Partial<SearchReceiptPayload>;
    if (
      typeof parsed.q !== 'string' ||
      typeof parsed.locale !== 'string' ||
      typeof parsed.hasResults !== 'boolean' ||
      typeof parsed.recordable !== 'boolean' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.nonce !== 'string' ||
      parsed.nonce.length < 16 ||
      parsed.exp * 1000 < now
    ) {
      return null;
    }
    return {
      q: parsed.q,
      locale: parsed.locale,
      hasResults: parsed.hasResults,
      recordable: parsed.recordable,
      exp: parsed.exp,
      nonce: parsed.nonce,
    };
  } catch {
    return null;
  }
}
