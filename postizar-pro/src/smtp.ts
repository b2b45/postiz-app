import net from 'node:net';
import tls from 'node:tls';
import { DeskError } from './errors.ts';

export type MailSocket = {
  write(data: string): void;
  once(event: 'data', listener: (chunk: Buffer) => void): void;
  on(event: 'data', listener: (chunk: Buffer) => void): void;
  off(event: 'data', listener: (chunk: Buffer) => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
  end(): void;
};

export type SmtpMessage = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
};

function dotStuff(body: string): string {
  return body
    .replace(/\r?\n/g, '\r\n')
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
}

export function mailData(message: Pick<SmtpMessage, 'from' | 'to' | 'subject' | 'html' | 'text'>): string {
  const subject = message.subject.replace(/[\r\n]+/g, ' ');
  const boundary = `postizar-${Date.now().toString(16)}`;
  const headers = [
    `From: ${message.from}`,
    `To: ${message.to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    message.text,
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    '',
    message.html,
    `--${boundary}--`,
    '',
  ].join('\r\n');
  return `${dotStuff(headers)}\r\n.\r\n`;
}

class Reader {
  private buffer = '';
  private waiters: ((line: string) => void)[] = [];

  constructor(socket: MailSocket) {
    socket.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      this.drain();
    });
  }

  private drain(): void {
    while (this.waiters.length) {
      const match = this.buffer.match(/^(?:.*\r?\n)*\d{3} .*\r?\n/);
      if (!match) return;
      const block = match[0];
      this.buffer = this.buffer.slice(block.length);
      const waiter = this.waiters.shift();
      if (waiter) waiter(block);
    }
  }

  read(): Promise<string> {
    const match = this.buffer.match(/^(?:.*\r?\n)*\d{3} .*\r?\n/);
    if (match) {
      this.buffer = this.buffer.slice(match[0].length);
      return Promise.resolve(match[0]);
    }
    return new Promise((resolve) => this.waiters.push(resolve));
  }
}

function expect(block: string, codes: number[], step: string): void {
  const code = Number(block.slice(0, 3));
  if (!codes.includes(code)) {
    throw new DeskError(`Email was refused at ${step} (${code}).`);
  }
}

/** Speak SMTP. `open` is injectable so tests can use a fake socket. */
export async function smtpSend(
  message: SmtpMessage,
  open?: () => Promise<MailSocket>,
  upgrade?: (socket: MailSocket) => Promise<MailSocket>
): Promise<void> {
  if (!message.host || !message.from || !message.to) {
    throw new DeskError('Email is on, but SMTP_HOST, SMTP_FROM and DIGEST_EMAIL_TO are needed.');
  }
  const connect =
    open ||
    (() =>
      new Promise<MailSocket>((resolve, reject) => {
        const socket =
          message.port === 465
            ? tls.connect({ host: message.host, port: message.port, servername: message.host })
            : net.connect({ host: message.host, port: message.port });
        socket.once('error', reject);
        socket.once('connect', () => resolve(socket as unknown as MailSocket));
      }));
  let socket = await connect();
  const say = (line: string) => socket.write(`${line}\r\n`);
  let reader = new Reader(socket);
  try {
    expect(await reader.read(), [220], 'connect');
    say('EHLO postizar-pro');
    expect(await reader.read(), [250], 'hello');
    if (message.port !== 465 && !open) {
      say('STARTTLS');
      expect(await reader.read(), [220], 'starttls');
      const plain = socket as unknown as net.Socket;
      plain.removeAllListeners('data');
      socket = await new Promise<MailSocket>((resolve, reject) => {
        const secure = tls.connect({ socket: plain, servername: message.host });
        secure.once('error', reject);
        secure.once('secureConnect', () => resolve(secure as unknown as MailSocket));
      });
      reader = new Reader(socket);
      say('EHLO postizar-pro');
      expect(await reader.read(), [250], 'hello again');
    } else if (message.port !== 465 && upgrade) {
      say('STARTTLS');
      expect(await reader.read(), [220], 'starttls');
      socket = await upgrade(socket);
      reader = new Reader(socket);
      say('EHLO postizar-pro');
      expect(await reader.read(), [250], 'hello again');
    }
    if (message.user) {
      say('AUTH LOGIN');
      expect(await reader.read(), [334], 'auth');
      say(Buffer.from(message.user).toString('base64'));
      expect(await reader.read(), [334], 'user');
      say(Buffer.from(message.pass).toString('base64'));
      expect(await reader.read(), [235], 'password');
    }
    say(`MAIL FROM:<${message.from}>`);
    expect(await reader.read(), [250], 'from');
    say(`RCPT TO:<${message.to}>`);
    expect(await reader.read(), [250, 251], 'to');
    say('DATA');
    expect(await reader.read(), [354], 'data');
    socket.write(mailData(message));
    expect(await reader.read(), [250], 'body');
    say('QUIT');
  } finally {
    socket.end();
  }
}
