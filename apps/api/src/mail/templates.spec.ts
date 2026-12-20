import { emailUrl, renderEmail, type EmailTemplate } from './templates.js';

const origin = 'https://witquarry.example';

describe('email templates', () => {
  it('builds locale-prefixed links on the trusted origin', () => {
    expect(emailUrl(origin, 'en', '/verify-email', { token: 'a+b/c' })).toBe(
      'https://witquarry.example/en/verify-email?token=a%2Bb%2Fc',
    );
    expect(emailUrl(origin, 'xx-YY', '/reset-password')).toBe(
      'https://witquarry.example/en/reset-password',
    );
    expect(emailUrl(origin, null, '/login')).toBe('https://witquarry.example/en/login');
  });

  it('escapes user-supplied values in HTML and keeps text readable', () => {
    const email = renderEmail(
      { kind: 'welcome', link: `${origin}/en/me` },
      { email: 'reader@example.com', fullName: '<script>alert("x")</script> & Co' },
    );

    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co');
    expect(email.text).toContain('Hi <script>alert("x")</script> & Co,');
    expect(email.html).not.toMatch(/<img|https?:\/\/(?!witquarry\.example)[^"\s]*\.(png|gif)/);
  });

  it('greets safely when the name is missing', () => {
    const email = renderEmail(
      { kind: 'account-suspended' },
      { email: 'reader@example.com', fullName: null },
    );
    expect(email.text).toContain('Hi there,');
    expect(email.html).toContain('Hi there,');
  });

  it('renders every template with subject, text, HTML, and its action link', () => {
    const link = `${origin}/en/login`;
    const templates: EmailTemplate[] = [
      { kind: 'email-verification', link, resend: false },
      { kind: 'email-verification', link, resend: true },
      { kind: 'welcome', link },
      { kind: 'password-reset', link },
      { kind: 'password-changed', reason: 'reset', link },
      { kind: 'password-changed', reason: 'changed', link },
      { kind: 'registration-notice', link },
      { kind: 'mfa-enrolled', link },
      { kind: 'mfa-reset', link },
      { kind: 'account-suspended' },
      { kind: 'account-restored', link },
      { kind: 'role-changed', role: 'EDITOR', change: 'granted', link },
      { kind: 'role-changed', role: 'OWNER', change: 'revoked', link },
      { kind: 'author-onboarded', displayName: 'Mira Stone', username: 'mira-stone', link },
      { kind: 'author-suspended' },
      { kind: 'author-restored', link },
      { kind: 'article-changes-requested', title: 'Tides', feedback: 'Add a source.', link },
      { kind: 'article-rejected', title: 'Tides', feedback: 'Out of scope.', link },
      { kind: 'article-approved', title: 'Tides', feedback: '', link },
      { kind: 'article-published', title: 'Tides', updated: false, link },
      { kind: 'article-published', title: 'Tides', updated: true, link },
      { kind: 'article-unpublished', title: 'Tides', reason: 'Source retracted.', link },
      { kind: 'delivery-test' },
    ];

    for (const template of templates) {
      const email = renderEmail(template, { email: 'a@example.com', fullName: 'Ada' });
      expect(email.subject.length).toBeGreaterThan(5);
      expect(email.html).toContain('<!DOCTYPE html>');
      expect(email.html).toContain('Witquarry');
      expect(email.text).toContain('Hi Ada,');
      if ('link' in template) {
        expect(email.text).toContain(template.link);
        expect(email.html).toContain(`href="${template.link}"`);
        expect(email.html).not.toContain(`>${template.link}<`);
        expect(email.html).toContain('Open the link directly');
      }
    }
  });

  it('puts the action link first in the plain-text body', () => {
    const link = `${origin}/en/verify-email?token=abc`;
    const email = renderEmail(
      { kind: 'email-verification', link, resend: false },
      { email: 'a@example.com', fullName: null },
    );
    expect(email.text.match(/https?:\/\/\S+/)?.[0]).toBe(link);
  });

  it('escapes article titles and editor feedback', () => {
    const email = renderEmail(
      {
        kind: 'article-changes-requested',
        title: '<img src=x onerror=alert(1)>',
        feedback: '<script>alert(1)</script>',
        link: `${origin}/en/creator/articles/1`,
      },
      { email: 'a@example.com', fullName: null },
    );
    expect(email.html).not.toContain('<img src=x');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
  });

  it('refuses non-http action links', () => {
    expect(() =>
      renderEmail(
        { kind: 'welcome', link: 'javascript:alert(1)' },
        { email: 'a@example.com', fullName: null },
      ),
    ).toThrow();
  });
});
