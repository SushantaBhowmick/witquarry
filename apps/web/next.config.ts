import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const DEFAULT_API_ORIGIN = "http://127.0.0.1:4000";
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

function readConfiguredApiOrigin(): string {
  return (
    sanitizeApiOrigin(process.env.API_URL) ??
    sanitizeApiOrigin(readApiUrlFromRootEnv()) ??
    DEFAULT_API_ORIGIN
  );
}

function readApiUrlFromRootEnv(): string | undefined {
  const rootEnv = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../.env",
  );

  try {
    const text = readFileSync(rootEnv, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("API_URL=") || trimmed.startsWith("#")) {
        continue;
      }
      return trimmed.slice("API_URL=".length).trim().replace(/^['"]|['"]$/g, "");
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

const apiOrigin = readConfiguredApiOrigin();

const nextConfig: NextConfig = {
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
    // Drafts, previews, submissions and review notes: never cached or indexed.
    return [
      { source: "/:locale/creator/:path*", headers: privateHeaders },
      { source: "/:locale/admin/:path*", headers: privateHeaders },
    ];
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
