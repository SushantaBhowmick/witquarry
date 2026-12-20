/** Same-origin API path for an asset; the web app proxies /api/v1 to the API. */
export function mediaUrl(assetId: string | null): string | null {
  return assetId ? `/api/v1/media/${assetId}` : null;
}

/** Anonymous path for an asset that is currently referenced by public content. */
export function publicMediaUrl(assetId: string | null): string | null {
  return assetId ? `/api/v1/public/media/${assetId}` : null;
}
