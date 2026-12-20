const API_ORIGIN = process.env.WITQUARRY_API_ORIGIN ?? 'http://127.0.0.1:4000';

/** Detail pages whose existence the proxy checks so unknown or private ones answer 404. */
const DETAIL_PAGE = /^\/([a-z]{2})\/(articles|authors|categories|topics)\/([^/]+)\/?$/;

export function publicDetailPage(pathname: string): { locale: string; kind: string; key: string } | null {
  const match = DETAIL_PAGE.exec(pathname);
  if (!match) return null;
  try {
    return { locale: match[1]!, kind: match[2]!, key: decodeURIComponent(match[3]!) };
  } catch {
    return { locale: match[1]!, kind: match[2]!, key: '' };
  }
}

/** HEAD check against the public API: false when missing, null when it can't tell. */
export async function publicResourceExists(kind: string, key: string): Promise<boolean | null> {
  if (!key) return false;
  try {
    const response = await fetch(`${API_ORIGIN}/api/v1/public/${kind}/${encodeURIComponent(key)}`, {
      method: 'HEAD',
      cache: 'no-store',
    });
    return response.status === 404 ? false : response.ok ? true : null;
  } catch {
    return null;
  }
}
