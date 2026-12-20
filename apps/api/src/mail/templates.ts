import { EMAIL_COPY, type EmailCopy, type EmailLocale } from './copy.js';

export const EMAIL_LOCALES = ['en'] as const satisfies readonly EmailLocale[];

export type EmailRecipient = {
  email: string;
  fullName: string | null;
  locale?: string | null;
};

export type EmailTemplate =
  | { kind: 'email-verification'; link: string; resend: boolean }
  | { kind: 'welcome'; link: string }
  | { kind: 'password-reset'; link: string }
  | { kind: 'password-changed'; reason: 'changed' | 'reset'; link: string }
  | { kind: 'registration-notice'; link: string }
  | { kind: 'mfa-enrolled'; link: string }
  | { kind: 'mfa-reset'; link: string }
  | { kind: 'account-suspended' }
  | { kind: 'account-restored'; link: string }
  | { kind: 'role-changed'; role: string; change: 'granted' | 'revoked'; link: string }
  | { kind: 'author-onboarded'; displayName: string; username: string; link: string }
  | { kind: 'author-suspended' }
  | { kind: 'author-restored'; link: string }
  | { kind: 'article-changes-requested'; title: string; feedback: string; link: string }
  | { kind: 'article-rejected'; title: string; feedback: string; link: string }
  | { kind: 'article-approved'; title: string; feedback: string; link: string }
  | { kind: 'article-published'; title: string; updated: boolean; link: string }
  | { kind: 'article-unpublished'; title: string; reason: string; link: string }
  | { kind: 'delivery-test' };

export type EmailKind = EmailTemplate['kind'];

export type RenderedEmail = {
  subject: string;
  text: string;
  html: string;
};

export type EmailTone = 'neutral' | 'success' | 'alert';

/** Content for one message, before it is placed in the shared layout. */
export type EmailContent = {
  subject: string;
  preheader: string;
  eyebrow: string;
  heading: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  note?: string;
  tone: EmailTone;
};

const BRAND = {
  canvas: '#F8F8F5',
  surface: '#FFFFFF',
  foreground: '#18232D',
  muted: '#526170',
  primary: '#155E63',
  border: '#DCE2E5',
  success: '#166534',
  error: '#B42318',
} as const;

const TONE_COLOR: Record<EmailTone, string> = {
  neutral: BRAND.primary,
  success: BRAND.success,
  alert: BRAND.error,
};

const SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',Times,serif";

export function resolveEmailLocale(locale: string | null | undefined): EmailLocale {
  const base = (locale ?? '').toLowerCase().split('-')[0];
  return EMAIL_LOCALES.find((candidate) => candidate === base) ?? 'en';
}

/** Builds a locale-prefixed link on the trusted frontend origin. */
export function emailUrl(
  origin: string,
  locale: string | null | undefined,
  pathname: string,
  query: Record<string, string> = {},
): string {
  const url = new URL(`/${resolveEmailLocale(locale)}${pathname}`, origin);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

export function renderEmail(
  template: EmailTemplate,
  recipient: EmailRecipient,
): RenderedEmail {
  const copy = EMAIL_COPY[resolveEmailLocale(recipient.locale)];
  const content = copy.templates(template);
  return {
    subject: content.subject,
    text: renderText(content, recipient, copy),
    html: renderHtml(content, recipient, copy),
  };
}

function greetingName(recipient: EmailRecipient): string | null {
  const name = recipient.fullName?.trim();
  return name ? name : null;
}

function renderText(
  content: EmailContent,
  recipient: EmailRecipient,
  copy: EmailCopy,
): string {
  const lines = [
    content.heading,
    '',
    copy.greeting(greetingName(recipient)),
    '',
    ...content.paragraphs.flatMap((paragraph) => [paragraph, '']),
  ];
  if (content.action) {
    lines.push(`${content.action.label}:`, content.action.url, '');
  }
  if (content.note) {
    lines.push(content.note, '');
  }
  lines.push(copy.signOff, '', '—', copy.footerReason(recipient.email), copy.footerAutomated);
  return lines.join('\n');
}

function renderHtml(
  content: EmailContent,
  recipient: EmailRecipient,
  copy: EmailCopy,
): string {
  const tone = TONE_COLOR[content.tone];
  const paragraphs = content.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:26px;color:${BRAND.foreground};">${escapeHtml(paragraph)}</p>`,
    )
    .join('');
  const action = content.action ? renderAction(content.action, copy) : '';
  const note = content.note
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td style="background:${BRAND.canvas};border-left:3px solid ${tone};border-radius:6px;padding:14px 16px;font-family:${SANS};font-size:14px;line-height:22px;color:${BRAND.muted};">${escapeHtml(content.note)}</td></tr></table>`
    : '';

  return `<!DOCTYPE html>
<html lang="${escapeHtml(resolveEmailLocale(recipient.locale))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(content.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.canvas};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.canvas};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="36" height="36" align="center" valign="middle" style="width:36px;height:36px;background:${BRAND.primary};border-radius:9px;font-family:${SERIF};font-size:20px;font-weight:bold;line-height:36px;color:#FFFFFF;">W</td>
<td style="padding-left:10px;font-family:${SERIF};font-size:22px;line-height:36px;color:${BRAND.foreground};">Witquarry</td>
</tr></table>
</td></tr>
<tr><td style="background:${BRAND.surface};border:1px solid ${BRAND.border};border-radius:14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="height:4px;line-height:4px;font-size:0;background:${tone};border-radius:14px 14px 0 0;">&nbsp;</td></tr>
<tr><td style="padding:32px 32px 28px;">
<p style="margin:0 0 10px;font-family:${SANS};font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${tone};">${escapeHtml(content.eyebrow)}</p>
<h1 style="margin:0 0 20px;font-family:${SERIF};font-size:28px;line-height:36px;font-weight:normal;color:${BRAND.foreground};">${escapeHtml(content.heading)}</h1>
<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:26px;color:${BRAND.foreground};">${escapeHtml(copy.greeting(greetingName(recipient)))}</p>
${paragraphs}
${action}
${note}
<p style="margin:8px 0 0;font-family:${SANS};font-size:16px;line-height:26px;color:${BRAND.foreground};">${escapeHtml(copy.signOff)}</p>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:20px 8px 0;font-family:${SANS};font-size:12px;line-height:19px;color:${BRAND.muted};text-align:center;">
<p style="margin:0 0 6px;">${escapeHtml(copy.footerReason(recipient.email))}</p>
<p style="margin:0 0 6px;">${escapeHtml(copy.footerAutomated)}</p>
<p style="margin:0;">${escapeHtml(copy.footerTagline)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function renderAction(
  action: { label: string; url: string },
  copy: EmailCopy,
): string {
  const href = escapeHtml(safeHttpUrl(action.url));
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td align="center" bgcolor="${BRAND.primary}" style="border-radius:10px;background:${BRAND.primary};">
<a href="${href}" target="_blank" rel="noopener" style="display:inline-block;padding:14px 24px;font-family:${SANS};font-size:16px;font-weight:600;line-height:20px;color:#FFFFFF;text-decoration:none;border-radius:10px;">${escapeHtml(action.label)}</a>
  </td></tr></table>
<p style="margin:0 0 24px;font-family:${SANS};font-size:13px;line-height:20px;color:${BRAND.muted};">${escapeHtml(copy.fallbackLead)} <a href="${href}" target="_blank" rel="noopener" style="color:${BRAND.primary};font-weight:600;text-decoration:underline;">${escapeHtml(copy.fallbackLabel)}</a></p>`;
}

function safeHttpUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Email links must use http or https');
  }
  return url.toString();
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
