import type { EmailContent, EmailTemplate } from './templates.js';

export type EmailLocale = 'en';

export type EmailCopy = {
  greeting: (name: string | null) => string;
  signOff: string;
  fallbackLead: string;
  fallbackLabel: string;
  footerReason: (email: string) => string;
  footerAutomated: string;
  footerTagline: string;
  templates: (template: EmailTemplate) => EmailContent;
};

const ROLE_LABELS: Record<string, string> = {
  MEMBER: 'Member',
  AUTHOR: 'Author',
  EDITOR: 'Editor',
  PUBLISHER: 'Publisher',
  TRANSLATOR: 'Translator',
  MARKETING: 'Marketing',
  FINANCE: 'Finance',
  MODERATOR: 'Moderator',
  SUPPORT: 'Support',
  OWNER: 'Owner',
};

const en: EmailCopy = {
  greeting: (name) => (name ? `Hi ${name},` : 'Hi there,'),
  signOff: '— The Witquarry team',
  fallbackLead: 'Button not working?',
  fallbackLabel: 'Open the link directly',
  footerReason: (email) =>
    `You are receiving this email because it concerns the Witquarry account for ${email}.`,
  footerAutomated: 'This is an automated message. Replies are not monitored.',
  footerTagline: 'Witquarry · Clear writing for people who need to understand something well.',
  templates: (template) => {
    switch (template.kind) {
      case 'email-verification':
        return {
          subject: 'Confirm your email for Witquarry',
          preheader: 'One click to finish creating your Witquarry account.',
          eyebrow: template.resend ? 'New verification link' : 'Welcome aboard',
          heading: 'Confirm your email address',
          paragraphs: [
            template.resend
              ? 'Here is the new verification link you asked for. Earlier links no longer work.'
              : 'Thanks for creating a Witquarry account. Confirm this email address to finish setting it up.',
          ],
          action: { label: 'Confirm email address', url: template.link },
          note: 'This link expires in 24 hours. If you did not create a Witquarry account, you can ignore this email.',
          tone: 'neutral',
        };
      case 'welcome':
        return {
          subject: 'Welcome to Witquarry',
          preheader: 'Your email is confirmed and your account is ready.',
          eyebrow: 'Account ready',
          heading: 'Welcome to Witquarry',
          paragraphs: [
            'Your email address is confirmed and your account is ready to use.',
            'Witquarry is built for careful, well-sourced writing. Sign in any time to manage your account and security settings.',
          ],
          action: { label: 'Go to your account', url: template.link },
          tone: 'success',
        };
      case 'password-reset':
        return {
          subject: 'Reset your Witquarry password',
          preheader: 'Use this link to choose a new password.',
          eyebrow: 'Password reset',
          heading: 'Reset your password',
          paragraphs: [
            'We received a request to reset the password for your Witquarry account. Choose a new password using the button below.',
          ],
          action: { label: 'Choose a new password', url: template.link },
          note: 'This link expires in 1 hour and works once. If you did not ask for a reset, ignore this email — your password stays the same.',
          tone: 'neutral',
        };
      case 'password-changed':
        return {
          subject: 'Your Witquarry password was changed',
          preheader: 'Your password changed and other sessions were signed out.',
          eyebrow: 'Security notice',
          heading:
            template.reason === 'reset'
              ? 'Your password was reset'
              : 'Your password was changed',
          paragraphs: [
            'The password for your Witquarry account was just updated, and every signed-in session was signed out.',
            'If you made this change, there is nothing else to do.',
          ],
          action: { label: 'Reset your password', url: template.link },
          note: 'If you did not make this change, reset your password right away to secure your account.',
          tone: 'alert',
        };
      case 'registration-notice':
        return {
          subject: 'Someone tried to create a Witquarry account with your email',
          preheader: 'You already have an account with this email address.',
          eyebrow: 'Account notice',
          heading: 'You already have an account',
          paragraphs: [
            'Someone tried to create a new Witquarry account using this email address. Because an account already exists, nothing was changed.',
            'If that was you, sign in instead. If you have forgotten your password, you can reset it from the sign-in page.',
          ],
          action: { label: 'Sign in', url: template.link },
          note: 'If this was not you, you can ignore this email. Your account is unchanged.',
          tone: 'neutral',
        };
      case 'mfa-enrolled':
        return {
          subject: 'Two-step verification is on for Witquarry',
          preheader: 'An authenticator app now protects your account.',
          eyebrow: 'Security notice',
          heading: 'Two-step verification is on',
          paragraphs: [
            'An authenticator app was added to your Witquarry account. You will be asked for a code when you sign in to privileged areas.',
            'Keep your recovery codes somewhere safe and offline. Resetting your password does not turn two-step verification off.',
          ],
          action: { label: 'Review security settings', url: template.link },
          note: 'If you did not set this up, reset your password and contact the Witquarry team.',
          tone: 'success',
        };
      case 'mfa-reset':
        return {
          subject: 'Two-step verification was reset on your Witquarry account',
          preheader: 'An administrator removed your authenticator.',
          eyebrow: 'Security notice',
          heading: 'Your two-step verification was reset',
          paragraphs: [
            'An authorized Witquarry administrator removed the authenticator from your account and signed out every session.',
            'Set up a new authenticator the next time you sign in to regain privileged access.',
          ],
          action: { label: 'Sign in and set up again', url: template.link },
          note: 'If you did not ask for this reset, contact the Witquarry team immediately.',
          tone: 'alert',
        };
      case 'account-suspended':
        return {
          subject: 'Your Witquarry account was suspended',
          preheader: 'Sign-in is paused for your account.',
          eyebrow: 'Account status',
          heading: 'Your account was suspended',
          paragraphs: [
            'Your Witquarry account has been suspended and all sessions were signed out. You will not be able to sign in while the suspension is in place.',
          ],
          note: 'If you believe this is a mistake, contact the Witquarry team.',
          tone: 'alert',
        };
      case 'account-restored':
        return {
          subject: 'Your Witquarry account was restored',
          preheader: 'You can sign in again.',
          eyebrow: 'Account status',
          heading: 'Your account was restored',
          paragraphs: [
            'The suspension on your Witquarry account was lifted. You can sign in again.',
          ],
          action: { label: 'Sign in', url: template.link },
          tone: 'success',
        };
      case 'role-changed': {
        const role = ROLE_LABELS[template.role] ?? template.role;
        const granted = template.change === 'granted';
        return {
          subject: granted
            ? `You were given the ${role} role on Witquarry`
            : `Your ${role} role on Witquarry was removed`,
          preheader: 'Your Witquarry access changed.',
          eyebrow: 'Access change',
          heading: granted ? `You now have the ${role} role` : `The ${role} role was removed`,
          paragraphs: granted
            ? [
                `An administrator gave your account the ${role} role. Privileged roles require two-step verification, so you were signed out and will be asked to verify when you next sign in.`,
              ]
            : [
                `An administrator removed the ${role} role from your account. Your other access is unchanged.`,
              ],
          action: { label: 'Sign in', url: template.link },
          note: 'If you did not expect this change, contact the Witquarry team.',
          tone: 'neutral',
        };
      }
      case 'author-onboarded':
        return {
          subject: 'Your Witquarry creator workspace is ready',
          preheader: `You are set up as ${template.displayName} (@${template.username}).`,
          eyebrow: 'Author onboarding',
          heading: 'Welcome to the creator workspace',
          paragraphs: [
            `Your author profile ${template.displayName} (@${template.username}) is active in draft-only mode.`,
            'Article writing tools are not available yet. We will let you know when you can start drafting. Until then, you can refine your profile and writing topics.',
          ],
          action: { label: 'Open creator workspace', url: template.link },
          note: 'You agreed to the Witquarry creator guidelines during onboarding. If you did not set up an author profile, contact the Witquarry team.',
          tone: 'success',
        };
      case 'author-suspended':
        return {
          subject: 'Your Witquarry author access was suspended',
          preheader: 'Author tools are paused. Your reader account is unchanged.',
          eyebrow: 'Author status',
          heading: 'Your author access was suspended',
          paragraphs: [
            'A Witquarry administrator suspended your author profile. Creator workspace actions are unavailable while the suspension is in place.',
            'Your account, reading preferences and any other access stay as they are, and you can keep signing in.',
          ],
          note: 'If you believe this is a mistake, contact the Witquarry team.',
          tone: 'alert',
        };
      case 'author-restored':
        return {
          subject: 'Your Witquarry author access was restored',
          preheader: 'Your creator workspace is available again.',
          eyebrow: 'Author status',
          heading: 'Your author access was restored',
          paragraphs: [
            'The suspension on your author profile was lifted. Your creator workspace is available again.',
          ],
          action: { label: 'Open creator workspace', url: template.link },
          tone: 'success',
        };
      case 'article-changes-requested':
        return {
          subject: `Changes requested: ${template.title}`,
          preheader: 'An editor reviewed your article and asked for changes.',
          eyebrow: 'Editorial review',
          heading: 'Your article needs a few changes',
          paragraphs: [
            `An editor reviewed “${template.title}” and asked for changes before it can be approved.`,
            'Open the article to read the feedback, update your draft and submit it again.',
          ],
          action: { label: 'Open article', url: template.link },
          note: `Editor feedback: ${template.feedback}`,
          tone: 'neutral',
        };
      case 'article-rejected':
        return {
          subject: `Not accepted: ${template.title}`,
          preheader: 'An editor reviewed your article and did not accept it.',
          eyebrow: 'Editorial review',
          heading: 'Your article was not accepted',
          paragraphs: [
            `An editor reviewed “${template.title}” and decided not to accept this submission.`,
            'Your draft and its history are kept. You can revise it and submit it again, and your author access is unchanged.',
          ],
          action: { label: 'Open article', url: template.link },
          note: `Editor feedback: ${template.feedback}`,
          tone: 'alert',
        };
      case 'article-approved':
        return {
          subject: `Approved: ${template.title}`,
          preheader: 'Your article was approved and is waiting to be published.',
          eyebrow: 'Editorial review',
          heading: 'Your article was approved',
          paragraphs: [
            `“${template.title}” was approved by an editor. It will appear on Witquarry once it is published.`,
            'Editing the draft now withdraws the approval, so the article would need another review.',
          ],
          action: { label: 'Open article', url: template.link },
          ...(template.feedback ? { note: `Editor feedback: ${template.feedback}` } : {}),
          tone: 'success',
        };
      case 'article-published':
        return {
          subject: template.updated ? `Update published: ${template.title}` : `Published: ${template.title}`,
          preheader: template.updated
            ? 'The new version of your article is now live.'
            : 'Your article is now live on Witquarry.',
          eyebrow: 'Publishing',
          heading: template.updated ? 'Your update is live' : 'Your article is published',
          paragraphs: [
            template.updated
              ? `The approved update to “${template.title}” replaced the previous published version.`
              : `“${template.title}” is now published on Witquarry.`,
          ],
          action: { label: 'Open article', url: template.link },
          tone: 'success',
        };
      case 'article-unpublished':
        return {
          subject: `Unpublished: ${template.title}`,
          preheader: 'Your article is no longer published.',
          eyebrow: 'Publishing',
          heading: 'Your article was unpublished',
          paragraphs: [
            `“${template.title}” was unpublished by the Witquarry editorial team and is no longer visible to readers.`,
            'Your draft and its history are kept. To publish it again, submit it for review.',
          ],
          action: { label: 'Open article', url: template.link },
          note: `Reason: ${template.reason}`,
          tone: 'alert',
        };
      case 'delivery-test':
        return {
          subject: 'Witquarry email delivery test',
          preheader: 'Your SMTP configuration can deliver email.',
          eyebrow: 'Delivery check',
          heading: 'Email delivery works',
          paragraphs: [
            'This message confirms that the Witquarry API can deliver email through the configured SMTP server.',
          ],
          tone: 'success',
        };
    }
  },
};

export const EMAIL_COPY: Record<EmailLocale, EmailCopy> = { en };
