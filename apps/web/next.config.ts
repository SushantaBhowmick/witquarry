import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { resolveSiteConfig } from "./src/lib/site/config";
import { legalDraftHeaderSources } from "./src/lib/site/indexing";

const DEFAULT_API_ORIGIN = "http://127.0.0.1:4000";
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** Process env first, then the monorepo root .env, the same file the API reads. */
function readSetting(key: string): string | undefined {
  return process.env[key] ?? readRootEnv(key);
}

function readRootEnv(key: string): string | undefined {
  const rootEnv = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../.env",
  );

  try {
    const text = readFileSync(rootEnv, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith(`${key}=`) || trimmed.startsWith("#")) {
        continue;
      }
      return trimmed.slice(key.length + 1).trim().replace(/^['"]|['"]$/g, "");
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function sanitizeApiOrigin(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  try {
    const url = new URL(value);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password
    ) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

const apiOrigin = sanitizeApiOrigin(readSetting("API_URL")) ?? DEFAULT_API_ORIGIN;
const site = resolveSiteConfig({
  NODE_ENV: process.env.NODE_ENV,
  WEB_ORIGIN: readSetting("WEB_ORIGIN"),
  PUBLIC_INDEXING_ENABLED: readSetting("PUBLIC_INDEXING_ENABLED"),
});

const nextConfig: NextConfig = {
  // Read only by server code (public data fetching, metadata, sitemap and robots).
  env: {
    WITQUARRY_API_ORIGIN: apiOrigin,
    WITQUARRY_SITE_ORIGIN: site.origin,
    WITQUARRY_INDEXING: String(site.indexing),
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiOrigin}/api/v1/:path*`,
      },
    ];
  },
  async headers() {
    const privateHeaders = [
      { key: "Cache-Control", value: "private, no-store" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ];
    // Drafts, previews, review notes and the reader's own account pages (reading list,
    // follows, reactions): never cached or indexed.
    const rules = [
      { source: "/:locale/me/:path*", headers: privateHeaders },
      { source: "/:locale/creator/:path*", headers: privateHeaders },
      { source: "/:locale/admin/:path*", headers: privateHeaders },
      // Unapproved legal drafts stay noindex even if public indexing is later enabled.
      ...legalDraftHeaderSources().map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
    // Development, preview and staging builds are never indexed.
    return site.indexing
      ? rules
      : [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }, ...rules];
  },
  async redirects() {
    return [
      {
        source: "/verify-email",
        destination: "/en/verify-email",
        permanent: false,
      },
      {
        source: "/reset-password",
        destination: "/en/reset-password",
        permanent: false,
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
