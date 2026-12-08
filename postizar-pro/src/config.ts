import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type Config = {
  host: string;
  port: number;
  basePath: string;
  dataDir: string;
  timeZone: string;
  accessToken: string;
  publicUrl: string;
  postizMode: 'mock' | 'live';
  postizUrl: string;
  postizApiKey: string;
  seedDemo: boolean;
  linkHosts: string[];
  defaultCampaign: string;
  packsDir: string;
  tier: 'basic' | 'pro' | 'pro+';
  zernio: {
    enabled: boolean;
    baseUrl: string;
    apiKey: string;
    platforms: string[];
    accounts: Record<string, string>;
  };
  email: {
    enabled: boolean;
    to: string;
    from: string;
    host: string;
    port: number;
    user: string;
    pass: string;
  };
  telegram: {
    enabled: boolean;
    token: string;
    chatId: string;
  };
};

function parseTier(value: string | undefined): 'basic' | 'pro' | 'pro+' {
  const key = (value || 'pro').trim().toLowerCase();
  if (key === 'basic') return 'basic';
  if (key === 'pro+' || key === 'proplus' || key === 'pro-plus') return 'pro+';
  return 'pro';
}

function flag(value: string | undefined, fallback = false): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function list(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/** Fill keys that are not already set. Real environment variables win. */
export function loadEnvFile(file: string, env: NodeJS.ProcessEnv): void {
  if (!existsSync(file)) return;
  const text = readFileSync(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (env[key] === undefined) env[key] = value;
  }
}

export function loadConfig(
  source: NodeJS.ProcessEnv = process.env,
  opts?: { envFile?: string | null }
): Config {
  const env: NodeJS.ProcessEnv = { ...source };
  if (opts?.envFile !== null) {
    const file = opts?.envFile
      ? opts.envFile
      : path.join(process.cwd(), '.env');
    loadEnvFile(file, env);
  }

  const mode = (env.POSTIZ_MODE || 'mock').trim().toLowerCase();
  if (mode !== 'mock' && mode !== 'live') {
    throw new Error('POSTIZ_MODE must be mock or live.');
  }

  const port = Number(env.PORT || '4420');
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be a number from 0 to 65535.');
  }

  const accounts: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith('ZERNIO_ACCOUNT_') || !value?.trim()) continue;
    accounts[key.slice('ZERNIO_ACCOUNT_'.length).toLowerCase()] = value.trim();
  }

  const hosts = list(env.LINK_HOSTS || 'viewbuyit.com');
  const zernioPlatforms = list(env.ZERNIO_PLATFORMS || 'tiktok,instagram');

  return {
    host: (env.HOST || '127.0.0.1').trim(),
    port,
    basePath: (env.BASE_PATH || '').trim().replace(/\/$/, ''),
    dataDir: path.resolve(env.DATA_DIR || path.join(process.cwd(), 'data')),
    timeZone: (env.TIMEZONE || 'Australia/Sydney').trim(),
    accessToken: (env.PRO_ACCESS_TOKEN || '').trim(),
    publicUrl: (env.PUBLIC_URL || '').trim().replace(/\/$/, ''),
    postizMode: mode,
    postizUrl: (env.POSTIZ_URL || 'http://127.0.0.1:4007').trim().replace(/\/$/, ''),
    postizApiKey: (env.POSTIZ_API_KEY || '').trim(),
    seedDemo: !flag(env.POSTIZ_MOCK_SEED, true) ? false : true,
    linkHosts: hosts,
    defaultCampaign: (env.DEFAULT_CAMPAIGN || '').trim(),
    packsDir: path.resolve(env.PACKS_DIR || path.join(process.cwd(), 'examples')),
    tier: parseTier(env.POSTIZAR_TIER),
    zernio: {
      enabled: flag(env.ZERNIO_ENABLED, false),
      baseUrl: (env.ZERNIO_BASE_URL || 'https://zernio.com/api/v2')
        .trim()
        .replace(/\/$/, ''),
      apiKey: (env.ZERNIO_API_KEY || '').trim(),
      platforms: zernioPlatforms,
      accounts,
    },
    email: {
      enabled: flag(env.DIGEST_EMAIL_ENABLED, false),
      to: (env.DIGEST_EMAIL_TO || '').trim(),
      from: (env.SMTP_FROM || env.SMTP_USER || '').trim(),
      host: (env.SMTP_HOST || '').trim(),
      port: Number(env.SMTP_PORT || '587'),
      user: (env.SMTP_USER || '').trim(),
      pass: env.SMTP_PASS || '',
    },
    telegram: {
      enabled: flag(env.DIGEST_TELEGRAM_ENABLED, false),
      token: (env.TELEGRAM_BOT_TOKEN || '').trim(),
      chatId: (env.TELEGRAM_CHAT_ID || '').trim(),
    },
  };
}
