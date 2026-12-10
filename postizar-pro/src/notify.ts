import type { Config } from './config.ts';
import type { DigestReport } from './digest.ts';
import { DeskError } from './errors.ts';
import { smtpSend } from './smtp.ts';

export type DigestTransport = {
  email?: (report: DigestReport) => Promise<void>;
  telegram?: (report: DigestReport) => Promise<void>;
};

type FetchLike = typeof fetch;

export function htmlEmail(report: DigestReport): string {
  const rows = report.byPlatform
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row.label)}</td><td>${row.published}</td><td>${row.failed}</td><td>${row.scheduled}</td></tr>`
    )
    .join('');
  return `<!doctype html><html><body style="font-family:Georgia,serif;color:#1c2416">
<p>PostiZar week</p>
<p>Published ${report.published} · Failed ${report.failed} · Still scheduled ${report.scheduled} · Waiting for approval ${report.awaiting}</p>
<table>${rows}</table>
<p>Results vary.</p>
<p>Runs on open-source software (AGPL-3.0). <a href="https://github.com/b2b45/postiz-app">Source code</a></p>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendTelegram(
  token: string,
  chatId: string,
  text: string,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  if (!token || !chatId) {
    throw new DeskError('Telegram is on, but TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are needed.');
  }
  let res: Response;
  try {
    res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
      }),
    });
  } catch {
    throw new DeskError('Could not reach Telegram.');
  }
  if (!res.ok) throw new DeskError('Telegram did not accept the message.');
}

export function transportFrom(config: Config, fetchImpl?: FetchLike): DigestTransport {
  const transport: DigestTransport = {};
  if (config.email.enabled) {
    transport.email = async (report) => {
      await smtpSend({
        host: config.email.host,
        port: config.email.port,
        user: config.email.user,
        pass: config.email.pass,
        from: config.email.from,
        to: config.email.to,
        subject: "PostiZar week",
        text: report.plain,
        html: htmlEmail(report),
      });
    };
  }
  if (config.telegram.enabled) {
    transport.telegram = async (report) => {
      await sendTelegram(config.telegram.token, config.telegram.chatId, report.plain, fetchImpl);
    };
  }
  return transport;
}

export async function deliverDigest(
  report: DigestReport,
  transport: DigestTransport
): Promise<{ email: boolean; telegram: boolean }> {
  const sent = { email: false, telegram: false };
  if (transport.email) {
    await transport.email(report);
    sent.email = true;
  }
  if (transport.telegram) {
    await transport.telegram(report);
    sent.telegram = true;
  }
  return sent;
}
