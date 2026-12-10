import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDigest, plainDigest } from '../src/digest.ts';
import { digestPage } from '../src/html.ts';
import { deliverDigest, transportFrom } from '../src/notify.ts';
import { mailData, smtpSend, type MailSocket } from '../src/smtp.ts';
import { seedMockWeek } from '../src/seed.ts';
import { desk } from './helpers.ts';

const now = new Date('2026-12-08T12:00:00.000Z');

test('the week counts published against failed and does not email unless asked', async () => {
  const { app, close } = await desk();
  try {
    seedMockWeek(app, now);
    const report = await buildDigest(app, now);
    assert.equal(report.published, 2);
    assert.equal(report.failed, 1);
    assert.equal(report.scheduled, 1);
    assert.equal(report.mock, true);
    assert.ok(report.clicks.some((click) => click.label.includes('YouTube') && click.total === '4'));
    assert.match(report.plain, /Published: 2/);
    assert.match(report.plain, /Failed: 1/);
    assert.match(report.plain, /Results vary/);
    assert.match(plainDigest(report), /Sample figures from mock mode/);

    const quiet = await deliverDigest(report, transportFrom(app.config));
    assert.deepEqual(quiet, { email: false, telegram: false });
    assert.equal(app.config.email.enabled, false);
    assert.equal(app.config.telegram.enabled, false);

    let mailed = '';
    const sent = await deliverDigest(report, {
      email: async (copy) => {
        mailed = copy.plain;
      },
    });
    assert.equal(sent.email, true);
    assert.match(mailed, /Failed: 1/);

    const page = digestPage(app.config, report);
    assert.match(page, /Published/);
    assert.match(page, /Failed/);
    assert.match(page, /Sample figures from mock mode/);
    assert.match(page, /not reachable/);
    assert.match(page, /Runs on open-source software \(AGPL-3.0\)\. <a href=\"https:\/\/github.com\/b2b45\/postiz-app\"/);
    assert.match(page, /Results vary/);
  } finally {
    close();
  }
});

test('smtp sends the week as a normal message', async () => {
  const commands: string[] = [];
  const responses = [
    '220 ready\r\n',
    '250 hello\r\n',
    '334 auth\r\n',
    '334 user\r\n',
    '235 ok\r\n',
    '250 from\r\n',
    '250 to\r\n',
    '354 go\r\n',
    '250 queued\r\n',
  ];
  const open = async (): Promise<MailSocket> => {
    const listeners: ((chunk: Buffer) => void)[] = [];
    let greeted = false;
    const push = (line: string) => {
      const chunk = Buffer.from(line);
      for (const listener of listeners) listener(chunk);
    };
    return {
      write(data: string) {
        commands.push(data);
        const next = responses.shift();
        if (next) push(next);
      },
      on(event, listener) {
        if (event !== 'data') return;
        listeners.push(listener as (chunk: Buffer) => void);
        if (!greeted) {
          greeted = true;
          queueMicrotask(() => push(responses.shift() || ''));
        }
      },
      once(event, listener) {
        this.on(event, listener);
      },
      off() {},
      end() {},
    };
  };
  await smtpSend(
    {
      host: 'mail.example',
      port: 465,
      user: 'desk',
      pass: 'secret',
      from: 'desk@example.com',
      to: 'admin@example.com',
      subject: "PostiZar week",
      text: 'Published: 2\nFailed: 1\nResults vary.',
      html: '<p>Published 2</p>',
    },
    open
  );
  const spoken = commands.join('');
  assert.match(spoken, /EHLO postizar-pro/);
  assert.match(spoken, /AUTH LOGIN/);
  assert.match(spoken, /MAIL FROM:<desk@example.com>/);
  assert.match(spoken, /RCPT TO:<admin@example.com>/);
  assert.match(spoken, /Results vary/);
  assert.doesNotMatch(spoken, /STARTTLS/);
  const raw = mailData({
    from: 'desk@example.com',
    to: 'admin@example.com',
    subject: "PostiZar week",
    text: 'Published: 1\nResults vary.',
    html: '<p>Results vary.</p>',
  });
  assert.match(raw, /Content-Type: text\/html/);
});
