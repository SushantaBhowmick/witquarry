import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const NODE_ENVIRONMENTS = ['development', 'test', 'production'] as const;
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export const MAIL_TRANSPORTS = ['capture', 'smtp'] as const;
export const STORAGE_DRIVERS = ['local', 'r2'] as const;
/** MAIL_DEV_ALLOWED_RECIPIENTS value that lets development SMTP mail reach any recipient. */
export const ALLOW_ALL_RECIPIENTS = '*';

export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];
export type MailTransportMode = (typeof MAIL_TRANSPORTS)[number];
export type StorageDriverName = (typeof STORAGE_DRIVERS)[number];

export type R2Settings = {
  bucket: string;
  region: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export type AppEnv = {
  nodeEnv: NodeEnvironment;
  port: number;
  webOrigin: string;
  databaseUrl: string;
  logLevel: LogLevel;
  jwtSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  accessTtlSeconds: number;
  memberIdleSeconds: number;
  memberAbsoluteSeconds: number;
  staffIdleSeconds: number;
  staffAbsoluteSeconds: number;
  mfaEncryptionKey: string;
  googleAuthEnabled: boolean;
  googleClientId: string | null;
  googleClientSecret: string | null;
  googleRedirectUri: string | null;
  mailTransport: MailTransportMode;
  smtpHost: string | null;
  smtpPort: number;
  smtpSecure: boolean;
  smtpRequireTls: boolean;
  smtpUser: string | null;
  smtpPassword: string | null;
  smtpFrom: string | null;
  mailDevAllowedRecipients: string[];
  /** Opt-in: write captured emails to apps/api/tmp/mail (capture transport, development only). */
  mailCaptureFiles: boolean;
  emailLinkOrigin: string;
  authLoginLimit: number;
  authLoginWindowSeconds: number;
  authRegisterLimit: number;
  authRegisterWindowSeconds: number;
  authRecoveryLimit: number;
  authRecoveryWindowSeconds: number;
  authMfaLimit: number;
  authMfaWindowSeconds: number;
  storageDriver: StorageDriverName;
  /** Present only when STORAGE_DRIVER=r2. */
  r2: R2Settings | null;
  mediaMaxUploadBytes: number;
  mediaUploadLimit: number;
  mediaUploadWindowSeconds: number;
  mediaUserQuotaBytes: number;
  mediaTotalQuotaBytes: number;
  mediaOrphanGraceHours: number;
  /** Saved checkpoints kept per article locale; older ones are pruned. */
  articleRevisionLimit: number;
};

export function findRepoRoot(
  start = path.dirname(fileURLToPath(import.meta.url)),
): string {
  let current = start;

  while (!existsSync(path.join(current, 'pnpm-workspace.yaml'))) {
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error(
        'Could not locate the repository root. Expected pnpm-workspace.yaml above the API.',
      );
    }
    current = parent;
  }

  return current;
}

export function validateEnv(source: Record<string, unknown>): AppEnv {
  const errors: string[] = [];
  const nodeEnv = readNodeEnv(source.NODE_ENV, errors);
  const port = readPort(source.PORT, errors);
  const webOrigin = readWebOrigin(source.WEB_ORIGIN, nodeEnv, errors);
  const databaseUrl = readDatabaseUrl(source.DATABASE_URL, errors);
  const logLevel = readLogLevel(source.LOG_LEVEL, nodeEnv, errors);
  const jwtSecret = readSecret(source.JWT_SECRET, 'JWT_SECRET', 32, errors);
  const jwtIssuer = readLabel(
    source.JWT_ISSUER,
    'JWT_ISSUER',
    'witquarry',
    errors,
  );
  const jwtAudience = readLabel(
    source.JWT_AUDIENCE,
    'JWT_AUDIENCE',
    'witquarry-api',
    errors,
  );
  const accessTtlSeconds = readBoundedInt(
    source.ACCESS_TTL_SECONDS,
    'ACCESS_TTL_SECONDS',
    600,
    60,
    3600,
    errors,
  );
  const memberIdleSeconds = readBoundedInt(
    source.MEMBER_IDLE_SECONDS,
    'MEMBER_IDLE_SECONDS',
    7 * 24 * 60 * 60,
    60,
    90 * 24 * 60 * 60,
    errors,
  );
  const memberAbsoluteSeconds = readBoundedInt(
    source.MEMBER_ABSOLUTE_SECONDS,
    'MEMBER_ABSOLUTE_SECONDS',
    30 * 24 * 60 * 60,
    60,
    365 * 24 * 60 * 60,
    errors,
  );
  const staffIdleSeconds = readBoundedInt(
    source.STAFF_IDLE_SECONDS,
    'STAFF_IDLE_SECONDS',
    12 * 60 * 60,
    60,
    7 * 24 * 60 * 60,
    errors,
  );
  const staffAbsoluteSeconds = readBoundedInt(
    source.STAFF_ABSOLUTE_SECONDS,
    'STAFF_ABSOLUTE_SECONDS',
    24 * 60 * 60,
    60,
    30 * 24 * 60 * 60,
    errors,
  );
  const mfaEncryptionKey = readMfaKey(source.MFA_ENCRYPTION_KEY, errors);
  const googleAuthEnabled = readFlag(
    source.GOOGLE_AUTH_ENABLED,
    'GOOGLE_AUTH_ENABLED',
    errors,
  );
  const google = readGoogle(source, googleAuthEnabled, nodeEnv, errors);
  const mail = readMail(source, nodeEnv, errors);
  const emailLinkOrigin = readOptionalOrigin(
    source.EMAIL_LINK_ORIGIN,
    'EMAIL_LINK_ORIGIN',
    webOrigin,
    errors,
  );
  const authLoginLimit = readBoundedInt(
    source.AUTH_LOGIN_LIMIT,
    'AUTH_LOGIN_LIMIT',
    10,
    1,
    1000,
    errors,
  );
  const authLoginWindowSeconds = readBoundedInt(
    source.AUTH_LOGIN_WINDOW_SECONDS,
    'AUTH_LOGIN_WINDOW_SECONDS',
    900,
    1,
    86_400,
    errors,
  );
  const authRegisterLimit = readBoundedInt(
    source.AUTH_REGISTER_LIMIT,
    'AUTH_REGISTER_LIMIT',
    5,
    1,
    1000,
    errors,
  );
  const authRegisterWindowSeconds = readBoundedInt(
    source.AUTH_REGISTER_WINDOW_SECONDS,
    'AUTH_REGISTER_WINDOW_SECONDS',
    3600,
    1,
    86_400,
    errors,
  );
  const authRecoveryLimit = readBoundedInt(
    source.AUTH_RECOVERY_LIMIT,
    'AUTH_RECOVERY_LIMIT',
    5,
    1,
    1000,
    errors,
  );
  const authRecoveryWindowSeconds = readBoundedInt(
    source.AUTH_RECOVERY_WINDOW_SECONDS,
    'AUTH_RECOVERY_WINDOW_SECONDS',
    3600,
    1,
    86_400,
    errors,
  );
  const authMfaLimit = readBoundedInt(
    source.AUTH_MFA_LIMIT,
    'AUTH_MFA_LIMIT',
    8,
    1,
    1000,
    errors,
  );
  const authMfaWindowSeconds = readBoundedInt(
    source.AUTH_MFA_WINDOW_SECONDS,
    'AUTH_MFA_WINDOW_SECONDS',
    900,
    1,
    86_400,
    errors,
  );
  const storageDriver = readStorageDriver(source.STORAGE_DRIVER, nodeEnv, errors);
  const r2 = storageDriver === 'r2' ? readR2(source, errors) : null;
  const mediaMaxUploadBytes = readBoundedInt(
    source.MEDIA_MAX_UPLOAD_BYTES,
    'MEDIA_MAX_UPLOAD_BYTES',
    5 * 1024 * 1024,
    64 * 1024,
    20 * 1024 * 1024,
    errors,
  );
  const mediaUploadLimit = readBoundedInt(
    source.MEDIA_UPLOAD_LIMIT,
    'MEDIA_UPLOAD_LIMIT',
    20,
    1,
    1000,
    errors,
  );
  const mediaUploadWindowSeconds = readBoundedInt(
    source.MEDIA_UPLOAD_WINDOW_SECONDS,
    'MEDIA_UPLOAD_WINDOW_SECONDS',
    3600,
    1,
    86_400,
    errors,
  );
  const mediaUserQuotaBytes = readBoundedInt(
    source.MEDIA_USER_QUOTA_BYTES,
    'MEDIA_USER_QUOTA_BYTES',
    25 * 1024 * 1024,
    1024 * 1024,
    1024 * 1024 * 1024,
    errors,
  );
  const mediaTotalQuotaBytes = readBoundedInt(
    source.MEDIA_TOTAL_QUOTA_BYTES,
    'MEDIA_TOTAL_QUOTA_BYTES',
    5 * 1024 * 1024 * 1024,
    1024 * 1024,
    1024 * 1024 * 1024 * 1024,
    errors,
  );
  const mediaOrphanGraceHours = readBoundedInt(
    source.MEDIA_ORPHAN_GRACE_HOURS,
    'MEDIA_ORPHAN_GRACE_HOURS',
    24,
    1,
    24 * 90,
    errors,
  );
  const articleRevisionLimit = readBoundedInt(
    source.ARTICLE_REVISION_LIMIT,
    'ARTICLE_REVISION_LIMIT',
    50,
    5,
    500,
    errors,
  );

  if (memberIdleSeconds > memberAbsoluteSeconds) {
    errors.push('MEMBER_IDLE_SECONDS cannot exceed MEMBER_ABSOLUTE_SECONDS');
  }
  if (staffIdleSeconds > staffAbsoluteSeconds) {
    errors.push('STAFF_IDLE_SECONDS cannot exceed STAFF_ABSOLUTE_SECONDS');
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n- ${errors.join('\n- ')}`,
    );
  }

  return {
    nodeEnv,
    port,
    webOrigin,
    databaseUrl,
    logLevel,
    jwtSecret,
    jwtIssuer,
    jwtAudience,
    accessTtlSeconds,
    memberIdleSeconds,
    memberAbsoluteSeconds,
    staffIdleSeconds,
    staffAbsoluteSeconds,
    mfaEncryptionKey,
    googleAuthEnabled,
    googleClientId: google.clientId,
    googleClientSecret: google.clientSecret,
    googleRedirectUri: google.redirectUri,
    mailTransport: mail.transport,
    smtpHost: mail.host,
    smtpPort: mail.port,
    smtpSecure: mail.secure,
    smtpRequireTls: mail.requireTls,
    smtpUser: mail.user,
    smtpPassword: mail.password,
    smtpFrom: mail.from,
    mailDevAllowedRecipients: mail.allowedRecipients,
    mailCaptureFiles: mail.captureFiles,
    emailLinkOrigin,
    authLoginLimit,
    authLoginWindowSeconds,
    authRegisterLimit,
    authRegisterWindowSeconds,
    authRecoveryLimit,
    authRecoveryWindowSeconds,
    authMfaLimit,
    authMfaWindowSeconds,
    storageDriver,
    r2,
    mediaMaxUploadBytes,
    mediaUploadLimit,
    mediaUploadWindowSeconds,
    mediaUserQuotaBytes,
    mediaTotalQuotaBytes,
    mediaOrphanGraceHours,
    articleRevisionLimit,
  };
}

function readStorageDriver(
  value: unknown,
  nodeEnv: NodeEnvironment,
  errors: string[],
): StorageDriverName {
  // Automated tests never touch real object storage, whatever .env says.
  if (nodeEnv === 'test' || value === undefined || value === '') {
    return 'local';
  }
  if (typeof value === 'string' && STORAGE_DRIVERS.some((driver) => driver === value)) {
    return value as StorageDriverName;
  }
  errors.push('STORAGE_DRIVER must be local or r2');
  return 'local';
}

function readR2(source: Record<string, unknown>, errors: string[]): R2Settings | null {
  const bucket = readRequiredText(source.R2_BUCKET, 'R2_BUCKET', errors);
  const accessKeyId = readRequiredText(source.R2_ACCESS_KEY_ID, 'R2_ACCESS_KEY_ID', errors);
  const secretAccessKey = readRequiredText(
    source.R2_SECRET_ACCESS_KEY,
    'R2_SECRET_ACCESS_KEY',
    errors,
  );
  const region = readOptionalText(source.R2_REGION) ?? 'auto';
  const endpoint = readR2Endpoint(source.R2_ENDPOINT, errors);
  if (bucket && !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    errors.push('R2_BUCKET must be a valid bucket name');
  }
  if (!/^[a-z0-9-]{1,32}$/.test(region)) {
    errors.push('R2_REGION must be a region label such as auto');
  }
  if (!bucket || !accessKeyId || !secretAccessKey || !endpoint) {
    return null;
  }
  return { bucket, region, endpoint, accessKeyId, secretAccessKey };
}

/** Only the Cloudflare R2 S3 endpoint shape is trusted, over HTTPS. */
function readR2Endpoint(value: unknown, errors: string[]): string | null {
  const text = readRequiredText(value, 'R2_ENDPOINT', errors);
  if (!text) {
    return null;
  }
  try {
    const url = new URL(text);
    const trusted =
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.pathname === '/' || url.pathname === '') &&
      !url.search &&
      !url.hash &&
      /^[a-f0-9]{32}(?:\.[a-z]{2,8})?\.r2\.cloudflarestorage\.com$/.test(url.hostname);
    if (!trusted) {
      errors.push(
        'R2_ENDPOINT must be https://<32-character account ID>.r2.cloudflarestorage.com without credentials or a path',
      );
      return null;
    }
    return url.origin;
  } catch {
    errors.push('R2_ENDPOINT must be a valid URL');
    return null;
  }
}

function readNodeEnv(value: unknown, errors: string[]): NodeEnvironment {
  if (value === undefined || value === '') {
    return 'development';
  }

  if (isNodeEnvironment(value)) {
    return value;
  }

  errors.push('NODE_ENV must be development, test, or production');
  return 'development';
}

function readPort(value: unknown, errors: string[]): number {
  if (value === undefined || value === '') {
    return 4000;
  }

  const port = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be an integer from 1 to 65535');
    return 4000;
  }

  return port;
}

function readWebOrigin(
  value: unknown,
  nodeEnv: NodeEnvironment,
  errors: string[],
): string {
  if (value === undefined || value === '') {
    if (nodeEnv === 'production') {
      errors.push('WEB_ORIGIN is required in production');
    }
    return 'http://localhost:3000';
  }

  return parseOrigin(value, 'WEB_ORIGIN', 'http://localhost:3000', errors);
}

function readOptionalOrigin(
  value: unknown,
  name: string,
  fallback: string,
  errors: string[],
): string {
  if (value === undefined || value === '') {
    return fallback;
  }

  return parseOrigin(value, name, fallback, errors);
}

function parseOrigin(
  value: unknown,
  name: string,
  fallback: string,
  errors: string[],
): string {
  if (typeof value !== 'string' || value.includes('*')) {
    errors.push(`${name} must be one explicit http(s) origin`);
    return fallback;
  }

  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      errors.push(`${name} must use http or https`);
    }
    if (url.username || url.password) {
      errors.push(`${name} must not include credentials`);
    }
    if (url.pathname !== '/' || url.search || url.hash) {
      errors.push(`${name} must be an origin without a path, query, or hash`);
    }
    return url.origin;
  } catch {
    errors.push(`${name} must be a valid origin`);
    return fallback;
  }
}

function readDatabaseUrl(value: unknown, errors: string[]): string {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push('DATABASE_URL is required');
    return '';
  }

  const databaseUrl = value.trim();
  if (/\s/.test(databaseUrl) || !/^postgres(ql)?:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL must be a PostgreSQL connection URL');
    return '';
  }

  return databaseUrl;
}

function readLogLevel(
  value: unknown,
  nodeEnv: NodeEnvironment,
  errors: string[],
): LogLevel {
  if (value === undefined || value === '') {
    return nodeEnv === 'development' ? 'debug' : 'info';
  }

  if (isLogLevel(value)) {
    return value;
  }

  errors.push('LOG_LEVEL must be debug, info, warn, or error');
  return 'info';
}

function readSecret(
  value: unknown,
  name: string,
  minLength: number,
  errors: string[],
): string {
  if (typeof value !== 'string' || value.trim().length < minLength) {
    errors.push(`${name} must be set and at least ${minLength} characters`);
    return '';
  }

  return value.trim();
}

function readLabel(
  value: unknown,
  name: string,
  fallback: string,
  errors: string[],
): string {
  if (value === undefined || value === '') {
    return fallback;
  }

  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{1,80}$/.test(value)) {
    errors.push(`${name} must be 1-80 letters, numbers, or . _ : -`);
    return fallback;
  }

  return value;
}

function readBoundedInt(
  value: unknown,
  name: string,
  fallback: number,
  min: number,
  max: number,
  errors: string[],
): number {
  if (value === undefined || value === '') {
    return fallback;
  }

  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    errors.push(`${name} must be an integer from ${min} to ${max}`);
    return fallback;
  }

  return parsed;
}

function readMfaKey(value: unknown, errors: string[]): string {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push('MFA_ENCRYPTION_KEY must be 32 bytes of base64');
    return '';
  }

  const encoded = value.trim();
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    errors.push('MFA_ENCRYPTION_KEY must be 32 bytes of base64');
    return '';
  }

  return encoded;
}

function readFlag(value: unknown, name: string, errors: string[]): boolean {
  if (value === undefined || value === '' || value === false || value === 'false') {
    return false;
  }

  if (value === true || value === 'true') {
    return true;
  }

  errors.push(`${name} must be true or false`);
  return false;
}

function readGoogle(
  source: Record<string, unknown>,
  enabled: boolean,
  nodeEnv: NodeEnvironment,
  errors: string[],
): {
  clientId: string | null;
  clientSecret: string | null;
  redirectUri: string | null;
} {
  if (!enabled) {
    return { clientId: null, clientSecret: null, redirectUri: null };
  }

  const clientId = readRequiredText(source.GOOGLE_CLIENT_ID, 'GOOGLE_CLIENT_ID', errors);
  const clientSecret = readRequiredText(
    source.GOOGLE_CLIENT_SECRET,
    'GOOGLE_CLIENT_SECRET',
    errors,
  );
  const redirectUri = readRedirect(
    source.GOOGLE_REDIRECT_URI,
    nodeEnv,
    errors,
  );

  return { clientId, clientSecret, redirectUri };
}

function readMail(
  source: Record<string, unknown>,
  nodeEnv: NodeEnvironment,
  errors: string[],
): {
  transport: MailTransportMode;
  host: string | null;
  port: number;
  secure: boolean;
  requireTls: boolean;
  user: string | null;
  password: string | null;
  from: string | null;
  allowedRecipients: string[];
  captureFiles: boolean;
} {
  const transport = readMailTransport(source.MAIL_TRANSPORT, nodeEnv, errors);
  const port = readBoundedInt(source.SMTP_PORT, 'SMTP_PORT', 587, 1, 65535, errors);
  const host = readOptionalText(source.SMTP_HOST);
  const user = readOptionalText(source.SMTP_USER);
  const password = readOptionalText(source.SMTP_PASSWORD);
  const from = readOptionalText(source.SMTP_FROM);
  const captureFiles =
    nodeEnv !== 'test' &&
    readFlagOr(source.MAIL_CAPTURE_FILES, 'MAIL_CAPTURE_FILES', false, errors);
  const secure = readFlagOr(source.SMTP_SECURE, 'SMTP_SECURE', port === 465, errors);
  const requireTls = readFlagOr(
    source.SMTP_REQUIRE_TLS,
    'SMTP_REQUIRE_TLS',
    true,
    errors,
  );
  const allowedRecipients = readRecipientAllowlist(
    source.MAIL_DEV_ALLOWED_RECIPIENTS,
    errors,
  );

  if (user && !password) {
    errors.push('SMTP_PASSWORD is required when SMTP_USER is set');
  }

  if (captureFiles && (transport !== 'capture' || nodeEnv !== 'development')) {
    errors.push('MAIL_CAPTURE_FILES is only allowed with MAIL_TRANSPORT=capture in development');
  }

  if (transport === 'smtp') {
    if (!host) {
      errors.push('SMTP_HOST is required when MAIL_TRANSPORT=smtp');
    }
    if (!from) {
      errors.push('SMTP_FROM is required when MAIL_TRANSPORT=smtp');
    } else if (!isMailbox(from)) {
      errors.push('SMTP_FROM must be an address or "Name <address>"');
    }
    if (port === 465 && !secure) {
      errors.push('SMTP_PORT 465 requires SMTP_SECURE=true');
    }
    if (!secure && !requireTls) {
      errors.push('SMTP_REQUIRE_TLS must be true unless SMTP_SECURE=true');
    }
    if (nodeEnv === 'development' && allowedRecipients.length === 0) {
      errors.push(
        'MAIL_DEV_ALLOWED_RECIPIENTS is required when MAIL_TRANSPORT=smtp in development',
      );
    }
  }

  return {
    transport,
    host,
    port,
    secure,
    requireTls,
    user,
    password,
    from,
    allowedRecipients,
    captureFiles,
  };
}

function readMailTransport(
  value: unknown,
  nodeEnv: NodeEnvironment,
  errors: string[],
): MailTransportMode {
  // Automated tests never reach a real mail server, whatever .env says.
  if (nodeEnv === 'test') {
    return 'capture';
  }

  const fallback: MailTransportMode = nodeEnv === 'production' ? 'smtp' : 'capture';
  if (value === undefined || value === '') {
    return fallback;
  }

  if (!isMailTransport(value)) {
    errors.push('MAIL_TRANSPORT must be capture or smtp');
    return fallback;
  }
  if (nodeEnv === 'production' && value !== 'smtp') {
    errors.push('MAIL_TRANSPORT must be smtp in production');
  }

  return value;
}

function readFlagOr(
  value: unknown,
  name: string,
  fallback: boolean,
  errors: string[],
): boolean {
  if (value === undefined || value === '') {
    return fallback;
  }

  return readFlag(value, name, errors);
}

function readRecipientAllowlist(value: unknown, errors: string[]): string[] {
  if (typeof value !== 'string' || value.trim() === '') {
    return [];
  }

  const entries = value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  if (entries.includes(ALLOW_ALL_RECIPIENTS)) {
    return [ALLOW_ALL_RECIPIENTS];
  }
  const valid = entries.every((entry) =>
    /^(?:[^\s@,]+@|@)[^\s@,]+\.[^\s@,]+$/.test(entry),
  );
  if (!valid) {
    errors.push(
      'MAIL_DEV_ALLOWED_RECIPIENTS must list email addresses, @domain entries, or * for every recipient',
    );
    return [];
  }

  return entries;
}

function isMailbox(value: string): boolean {
  return /^(?:[^<>]*<\s*[^\s@<>]+@[^\s@<>]+\s*>|[^\s@<>]+@[^\s@<>]+)$/.test(value);
}

function isMailTransport(value: unknown): value is MailTransportMode {
  return (
    typeof value === 'string' &&
    MAIL_TRANSPORTS.some((transport) => transport === value)
  );
}

function readRequiredText(
  value: unknown,
  name: string,
  errors: string[],
): string | null {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push(`${name} is required when the feature is enabled`);
    return null;
  }

  return value.trim();
}

function readOptionalText(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }

  return value.trim();
}

function readRedirect(
  value: unknown,
  nodeEnv: NodeEnvironment,
  errors: string[],
): string | null {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push(
      'GOOGLE_REDIRECT_URI is required when Google sign-in is enabled',
    );
    return null;
  }

  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      errors.push('GOOGLE_REDIRECT_URI must use http or https');
    }
    if (nodeEnv === 'production' && url.protocol !== 'https:') {
      errors.push('GOOGLE_REDIRECT_URI must use https in production');
    }
    if (url.username || url.password || url.search || url.hash) {
      errors.push(
        'GOOGLE_REDIRECT_URI must be an exact URL without credentials, query, or hash',
      );
    }
    return url.origin + url.pathname;
  } catch {
    errors.push('GOOGLE_REDIRECT_URI must be a valid URL');
    return null;
  }
}

function isNodeEnvironment(value: unknown): value is NodeEnvironment {
  return (
    typeof value === 'string' &&
    NODE_ENVIRONMENTS.some((environment) => environment === value)
  );
}

function isLogLevel(value: unknown): value is LogLevel {
  return (
    typeof value === 'string' && LOG_LEVELS.some((level) => level === value)
  );
}
