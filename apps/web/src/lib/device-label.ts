// Order matters: Edge and Opera user agents also contain "Chrome", and Chrome contains "Safari".
const BROWSERS: [RegExp, string][] = [
  [/edg(e|a|ios)?\//i, 'Edge'],
  [/opr\/|opera/i, 'Opera'],
  [/firefox|fxios/i, 'Firefox'],
  [/chrome|crios|chromium/i, 'Chrome'],
  [/safari/i, 'Safari'],
  // Stored labels are truncated, which can cut "Safari" off; "Version/" comes earlier.
  [/version\/[\d.]+/i, 'Safari'],
];

const SYSTEMS: [RegExp, string][] = [
  [/iphone|ipad|ipod/i, 'iOS'],
  [/android/i, 'Android'],
  [/windows/i, 'Windows'],
  [/mac os x|macintosh/i, 'macOS'],
  [/cros/i, 'ChromeOS'],
  [/linux/i, 'Linux'],
];

const MOBILE = /iphone|ipod|android.*mobile|mobile/i;

function match(source: string, table: [RegExp, string][]) {
  return table.find(([pattern]) => pattern.test(source))?.[1] ?? null;
}

export interface DeviceInfo {
  browser: string | null;
  os: string | null;
  mobile: boolean;
}

export function describeDevice(userAgent: string): DeviceInfo {
  return {
    browser: match(userAgent, BROWSERS),
    os: match(userAgent, SYSTEMS),
    mobile: MOBILE.test(userAgent),
  };
}
