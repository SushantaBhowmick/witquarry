import { PUBLIC_CONTACT_EMAIL, PUBLIC_SUPPORT_EMAIL } from '@/lib/site/brand';

export const DRAFT_NOTICE =
  'This page is a draft for founder and legal review. It is not an approved policy, does not claim legal compliance, and stays unpublished from search indexing until that review is complete.';

export const privacySections = [
  {
    id: 'who',
    title: 'Who this draft is about',
    body: [
      'Witquarry is an independent editorial publishing and discovery platform. This draft describes the information the current application actually collects and uses.',
      'A legal entity name, registered address, representative and governing jurisdiction have not been confirmed. Those details will be added only after founder and legal review.',
    ],
  },
  {
    id: 'account',
    title: 'Account registration and profile information',
    body: [
      'Registration collects an email address, a password, and optionally a full name. The email address is private. After verification, the account can sign in. This device may briefly remember the registration email in localStorage so sign-in can be pre-filled.',
      'Members may add a comment display name. That name can appear with public comments. Account email, password hash, and date of birth are never shown on public pages.',
      'Date of birth is collected only during author onboarding, stored as a date, excluded from API responses, and kept out of browser storage. There is currently no age gate on registration. Age eligibility and child-privacy requirements remain an unresolved founder and legal review item. This application is not presented as suitable for unrestricted use by children.',
    ],
  },
  {
    id: 'public',
    title: 'Public and private information',
    body: [
      'Public information can include an author display name, username, bio, author photo if provided, published articles, public comments, and public engagement counts.',
      'Private information includes email address, password, sessions, MFA secrets, date of birth, draft articles, private editorial notes, reading history, bookmarks, follows, reactions, interests, and analytics preferences.',
    ],
  },
  {
    id: 'auth',
    title: 'Authentication, sessions and security notices',
    body: [
      'Sign-in uses a short-lived access cookie and a rotating refresh cookie backed by a revocable server session. Staff accounts require authenticator MFA. Members can review and revoke their own sessions.',
      'The application sends account and security emails such as verification, password reset, and author lifecycle notices. Production outbound delivery is not yet configured; local development uses a mail sink. noreply@ addresses are not used for outbound delivery until production SMTP is configured.',
      'Optional Google sign-in exists in the API and stays disabled until it is configured. There is currently no Google button on the website.',
    ],
  },
  {
    id: 'activity',
    title: 'Contributions, preferences and reading activity',
    body: [
      'Authors create drafts, upload images, submit work for editorial review, and publish only after approval. Readers can react, bookmark, follow authors, comment, and report comments.',
      'Reading interests and personalization order are optional account preferences. Personal reading history is off unless the member enables it, and it stays independent of analytics consent.',
    ],
  },
  {
    id: 'analytics',
    title: 'Optional analytics and search demand',
    body: [
      'Website and search analytics stay off until explicit consent. Guests choose in the consent banner or Privacy preferences. Signed-in accounts store the preference on the server. Analytics is disabled by default.',
      'When consent is granted, the service may record first-party page views, article views, qualified reads, and intentional searches. Pseudonymous visitor and session identifiers are stored in cookies scoped to analytics requests. Country-level geography is ignored unless a trusted proxy is later configured.',
      'Search-demand measurement stores a privacy-filtered term and daily counts, not a visitor identity with the term. Queries that look like email addresses, phone numbers, credentials, URLs or long hex strings are excluded. That filter is conservative and imperfect. Pseudonymous or aggregated data is not necessarily impossible to associate with an individual.',
      'Turning analytics off stops future measurement on that browser and, when signed in, on the account. It does not delete analytics already collected. Raw analytics events and search-demand aggregates currently retain for 90 days. Search receipt identifiers retain for 2 days.',
    ],
  },
  {
    id: 'media',
    title: 'Media, hosting and service providers',
    body: [
      'Uploaded images are re-encoded and stored through the configured storage driver. Local development uses local disk storage. Production object storage is planned on Cloudflare R2 and is not configured in this milestone.',
      'The application uses PostgreSQL for accounts and content. Production hosting, DNS, TLS and outbound email remain upcoming. No advertising network or third-party analytics product is used.',
    ],
  },
  {
    id: 'rights',
    title: 'Requests, correction and account closure',
    body: [
      `For privacy, access, correction, deletion or account-closure requests, email ${PUBLIC_SUPPORT_EMAIL}. Self-service account deletion and data export are not implemented. Support requests are the current channel; this draft does not promise a response time or a particular legal outcome.`,
      `General inquiries can also go to ${PUBLIC_CONTACT_EMAIL}.`,
    ],
  },
] as const;

export const termsSections = [
  {
    id: 'draft',
    title: 'Draft status',
    body: [
      'These terms are a review draft. They do not create a binding public contract until the founder and legal review approve them. No legal entity, registered address, governing law or dispute forum is stated here because those facts are not yet confirmed.',
    ],
  },
  {
    id: 'accounts',
    title: 'Accounts',
    body: [
      'You are responsible for the accuracy of the information you submit, for keeping sign-in credentials confidential, and for activity on your account. Staff accounts must complete MFA.',
      'Eligibility, including any age condition, is unresolved and requires founder and legal review. Registration currently has no minimum-age check.',
    ],
  },
  {
    id: 'use',
    title: 'Acceptable use',
    body: [
      'Use Witquarry to read, discuss and, if you become an author, submit original work. Do not attempt unauthorized access, disrupt the service, scrape private data, impersonate others, or post unlawful, abusive or deceptive material.',
    ],
  },
  {
    id: 'authors',
    title: 'Author submissions and publication',
    body: [
      'Authors keep responsibility for the work they submit. Publication is an editorial decision. Submission does not guarantee review speed, approval, reach, earnings or payment. Author payouts are not available.',
      'A proposed publishing permission would let Witquarry host, display and distribute approved work on the platform while the author retains ownership. The exact license wording needs legal review before launch.',
    ],
  },
  {
    id: 'editorial',
    title: 'Editorial discretion, moderation and restrictions',
    body: [
      'Editors may request changes, reject, approve, publish or unpublish work. Moderators may hide comments and act on reports. Accounts may be suspended when needed to protect the service or other people.',
      'There is no automated appeal workflow. Contact support about a moderation decision.',
    ],
  },
  {
    id: 'ip',
    title: 'Intellectual property and prohibited content',
    body: [
      'Do not submit work you do not have the right to publish. Witquarry names, logos and site design remain the platform’s. Copyright and attribution concerns can be sent to support.',
    ],
  },
  {
    id: 'availability',
    title: 'Availability, liability and disputes',
    body: [
      'The service may change or be unavailable. Any limitation of liability, indemnity, warranty disclaimer or dispute process must be reviewed by counsel before public launch and is not adopted by this draft.',
      `Questions about these draft terms: ${PUBLIC_SUPPORT_EMAIL}. General inquiries: ${PUBLIC_CONTACT_EMAIL}.`,
    ],
  },
] as const;

export const cookieRows = [
  { name: 'wq_access', purpose: 'Short-lived sign-in access token', lifetime: 'About 10 minutes by default', kind: 'Essential' },
  { name: 'wq_refresh', purpose: 'Rotating refresh session', lifetime: 'Until idle or absolute session expiry; members default to 7 days idle and 30 days absolute', kind: 'Essential' },
  { name: 'wq_mfa', purpose: 'Pending MFA challenge', lifetime: '10 minutes', kind: 'Essential' },
  { name: 'wq_oauth', purpose: 'Google sign-in transaction, only if Google login is enabled', lifetime: '10 minutes', kind: 'Essential' },
  { name: 'wq_ac', purpose: 'Analytics consent granted or denied', lifetime: '1 year', kind: 'Optional analytics' },
  { name: 'wq_aid', purpose: 'Pseudonymous analytics visitor identifier, set only after consent', lifetime: '1 year', kind: 'Optional analytics' },
  { name: 'wq_asid', purpose: 'Analytics session identifier, set only after consent', lifetime: '30 minutes', kind: 'Optional analytics' },
] as const;

export const cookieSections = [
  {
    id: 'storage',
    title: 'Browser storage that is not a cookie',
    body: [
      'The site locale is carried in the URL, such as /en, rather than a locale cookie. CSRF protection uses a request header, not a cookie. After registration, this device may keep the pending or just-verified email in localStorage so the sign-in form can be pre-filled; that value is removed after it is used.',
      'Analytics consent is also stored in localStorage as wq_analytics_consent with the value granted, denied or left unset. An intentional search stores a one-time sessionStorage intent (wq_search_intent) so a completed search can be measured once. Essential sign-in continues to work if optional analytics storage is declined or cleared.',
    ],
  },
  {
    id: 'consent',
    title: 'How consent is managed',
    body: [
      'Optional analytics stay off until you allow them. Guests can reopen Privacy preferences from the footer or from this page. Signed-in members manage the same analytics choice in account settings; the account preference is the source of truth after sign-in.',
      'Reading history is a separate account control and is not turned on by analytics consent. Search-demand measurement uses the same analytics consent and records only intentional completed searches.',
    ],
  },
] as const;

export const communitySections = [
  {
    id: 'respect',
    title: 'Respectful participation',
    body: [
      'Discuss the writing, not the person. Disagreement is welcome when it stays specific and civil.',
    ],
  },
  {
    id: 'abuse',
    title: 'Harassment, hate and private information',
    body: [
      'Do not harass, threaten, or target people. Hate or discriminatory attacks are not allowed. Do not post another person’s private information.',
    ],
  },
  {
    id: 'spam',
    title: 'Spam and deceptive engagement',
    body: [
      'Do not flood discussions, post deceptive promotions, manipulate reactions, or impersonate other people.',
    ],
  },
  {
    id: 'moderation',
    title: 'Reporting and moderation',
    body: [
      'Signed-in readers can report a comment. Moderators can hide comments and act on reports. Authors and staff can disable comments on an article where that control exists.',
      'There is no automated appeal workflow. If you believe a moderation decision was mistaken, contact support.',
      `Moderation and support questions: ${PUBLIC_SUPPORT_EMAIL}.`,
    ],
  },
] as const;

export const editorialSections = [
  {
    id: 'original',
    title: 'Original and meaningful work',
    body: [
      'Submit work you wrote or have the right to publish. Explain something useful. Do not copy articles, scrape paywalled sources, or publish unverified claims as fact.',
    ],
  },
  {
    id: 'sources',
    title: 'Sources, attribution and accuracy',
    body: [
      'Cite reliable sources. Attribute quotations and third-party material. Correct mistakes. Headlines should describe the article, not mislead.',
    ],
  },
  {
    id: 'craft',
    title: 'Structure, readability and images',
    body: [
      'Use a clear title, a useful structure and readable prose. Provide meaningful alternative text for images. JPEG, PNG or WebP images are accepted; article images may be up to 5 MB.',
    ],
  },
  {
    id: 'ai',
    title: 'AI-assisted writing',
    body: [
      'If you use AI tools, you remain responsible for accuracy, originality, sources and the final text. Do not submit unreviewed generated copy. This platform does not run automated AI or plagiarism detection.',
    ],
  },
  {
    id: 'review',
    title: 'Submission and review',
    body: [
      'Save drafts in the creator workspace, submit when ready, and respond to requested changes. Editors may approve, reject or later unpublish. Human authors remain responsible for what they submit.',
    ],
  },
] as const;

export const contentPolicySections = [
  {
    id: 'report',
    title: 'What you can report',
    body: [
      'Contact support about copyright concerns, incorrect or misleading published content, attribution problems, privacy concerns, inappropriate published material, or requests for correction.',
    ],
  },
  {
    id: 'how',
    title: 'How to send a report',
    body: [
      `Email ${PUBLIC_SUPPORT_EMAIL} with the page URL, a short description, and any supporting details you can share. Signed-in readers can also report individual comments on the article page.`,
      'This draft does not promise a legally guaranteed response time and does not create an automated takedown system. Staff review reports with the tools that currently exist.',
    ],
  },
] as const;
