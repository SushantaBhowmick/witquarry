import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { MailDelivery, type MailSettings, type OutboundEmail } from './delivery.js';

const token = 'secret-token-value-1234567890';

const message: OutboundEmail = {
  template: 'password-reset',
  to: 'reader@example.com',
  subject: 'Reset your Witquarry password',
  text: `https://witquarry.example/en/reset-password?token=${token}`,
  html: `<a href="https://witquarry.example/en/reset-password?token=${token}">x</a>`,
};

function settings(overrides: Partial<MailSettings> = {}): MailSettings {
  return {
    nodeEnv: 'development',
    mode: 'smtp',
    host: 'smtp.example.com',
    port: 587,
    secure: false,
    requireTls: true,
    user: 'sender@example.com',
    password: 'smtp-password-value',
    from: 'Witquarry <no-reply@example.com>',
    allowedRecipients: ['reader@example.com', '@team.example'],
    captureDir: null,
    ...overrides,
  };
}

function recorder() {
  const entries: Array<{ level: string; message: string; fields: Record<string, unknown> }> = [];
  const push = (level: string) => (message: string, fields: Record<string, unknown>) =>
    entries.push({ level, message, fields });
  return { entries, log: { info: push('info'), warn: push('warn'), error: push('error') } };
}

function fakeTransport(sendMail: (mail: Record<string, unknown>) => Promise<unknown>) {
  const transport = { sendMail: vi.fn(sendMail), verify: vi.fn(async () => true), close: vi.fn() };
  const create = vi
    .spyOn(nodemailer as unknown as { createTransport: (o: unknown) => unknown }, 'createTransport')
    .mockReturnValue(transport);
  return { transport, create };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('MailDelivery', () => {
  it('captures in memory without touching SMTP', async () => {
    const create = vi.spyOn(
      nodemailer as unknown as { createTransport: (o: unknown) => unknown },
      'createTransport',
    );
    const delivery = new MailDelivery(settings({ mode: 'capture' }), recorder().log);
    await expect(delivery.send(message)).resolves.toBe('captured');
    expect(delivery.captured).toHaveLength(1);
    expect(create).not.toHaveBeenCalled();
  });

  it('creates one TLS transport with bounded timeouts and reuses it', async () => {
    const { transport, create } = fakeTransport(async () => ({}));
    const delivery = new MailDelivery(settings(), recorder().log);
    await delivery.send(message);
    await delivery.send(message);

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      requireTLS: true,
      tls: { minVersion: 'TLSv1.2' },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    expect(transport.sendMail).toHaveBeenCalledTimes(2);
    expect(transport.sendMail.mock.calls[0]?.[0]).toMatchObject({
      from: 'Witquarry <no-reply@example.com>',
      to: 'reader@example.com',
      text: message.text,
      html: message.html,
    });
  });

  it('suppresses development recipients outside the allowlist', async () => {
    const { transport } = fakeTransport(async () => ({}));
    const delivery = new MailDelivery(settings(), recorder().log);

    await expect(delivery.send({ ...message, to: 'stranger@other.example' })).resolves.toBe(
      'suppressed',
    );
    await expect(delivery.send({ ...message, to: 'Writer@Team.example' })).resolves.toBe('sent');
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    expect(delivery.captured).toHaveLength(0);
  });

  it('never writes capture files in smtp mode, even when a directory is configured', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'wq-mail-'));
    try {
      fakeTransport(async () => {
        throw Object.assign(new Error('down'), { code: 'ECONNECTION' });
      });
      const delivery = new MailDelivery(settings({ captureDir: dir }), recorder().log);

      await expect(delivery.send(message)).resolves.toBe('failed');
      await expect(delivery.send({ ...message, to: 'stranger@other.example' })).resolves.toBe(
        'suppressed',
      );
      expect(delivery.captured).toHaveLength(0);
      expect(await readdir(dir)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes capture files only when a directory is opted in, without logging content', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'wq-mail-'));
    try {
      const { entries, log } = recorder();
      const delivery = new MailDelivery(settings({ mode: 'capture', captureDir: dir }), log);
      await expect(delivery.send(message)).resolves.toBe('captured');

      expect((await readdir(dir)).sort()).toEqual([
        expect.stringMatching(/-password-reset\.html$/),
        expect.stringMatching(/-password-reset\.json$/),
      ]);
      const logged = JSON.stringify(entries);
      expect(logged).not.toContain(token);
      expect(logged).not.toContain('reader@example.com');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('allows every real development recipient with the * allowlist entry', () => {
    fakeTransport(async () => ({}));
    const delivery = new MailDelivery(settings({ allowedRecipients: ['*'] }), recorder().log);
    expect(delivery.isAllowed('anyone@gmail.com')).toBe(true);
    expect(delivery.isAllowed('founder@witquarry.com')).toBe(true);
  });

  it('never lets the * entry send test-domain mail to the relay, but honours explicit entries', async () => {
    const { transport } = fakeTransport(async () => ({}));
    const { entries, log } = recorder();
    const delivery = new MailDelivery(settings({ allowedRecipients: ['*', 'qa@team.example'] }), log);
    for (const to of ['mira@example.com', 'Dana@EXAMPLE.org', 'x@mail.example', 'y@host.test', 'z@a.invalid', 'w@localhost']) {
      expect(delivery.isAllowed(to)).toBe(false);
    }
    expect(delivery.isAllowed('qa@team.example')).toBe(true);
    expect(delivery.isAllowed('someone@notexample.com')).toBe(true);

    await expect(delivery.send({ ...message, to: 'mira@example.com' })).resolves.toBe('suppressed');
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(JSON.stringify(entries)).toContain('test-domain recipients');
    expect(JSON.stringify(entries)).not.toContain('mira@example.com');
  });

  it('ignores the development allowlist in production', () => {
    fakeTransport(async () => ({}));
    const delivery = new MailDelivery(
      settings({ nodeEnv: 'production', allowedRecipients: [] }),
      recorder().log,
    );
    expect(delivery.isAllowed('anyone@example.com')).toBe(true);
  });

  it('reports failures without throwing or leaking tokens and credentials', async () => {
    fakeTransport(async () => {
      const error = new Error(
        `Invalid login for sender@example.com smtp-password-value ${token}`,
      ) as Error & { code: string; response: string };
      error.code = 'EAUTH';
      error.response = `535 ${token}`;
      throw error;
    });
    const { entries, log } = recorder();
    const delivery = new MailDelivery(settings(), log);

    await expect(delivery.send(message)).resolves.toBe('failed');
    const logged = JSON.stringify(entries);
    expect(logged).toContain('EAUTH');
    expect(logged).not.toContain(token);
    expect(logged).not.toContain('smtp-password-value');
    expect(logged).not.toContain('reader@example.com');
  });
});
