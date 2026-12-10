import type { App } from './approval.ts';
import { platformLabel } from './platforms.ts';
import type { AnalyticsRow, RemotePost } from './postiz.ts';
import { formatDay, weekRange } from './time.ts';

export type PlatformTally = {
  platform: string;
  label: string;
  published: number;
  failed: number;
  scheduled: number;
};

export type DigestFailure = {
  platform: string;
  label: string;
  when: string;
  content: string;
  error: string;
};

export type DigestAnalytics = {
  platform: string;
  label: string;
  name: string;
  rows: AnalyticsRow[];
  note: string;
};

export type DigestReport = {
  start: string;
  end: string;
  timeZone: string;
  published: number;
  failed: number;
  scheduled: number;
  awaiting: number;
  byPlatform: PlatformTally[];
  failures: DigestFailure[];
  analytics: DigestAnalytics[];
  clicks: { label: string; total: string }[];
  mock: boolean;
  plain: string;
};

function tallyFor(map: Map<string, PlatformTally>, platform: string): PlatformTally {
  const key = platform || 'other';
  let row = map.get(key);
  if (!row) {
    row = { platform: key, label: platformLabel(key), published: 0, failed: 0, scheduled: 0 };
    map.set(key, row);
  }
  return row;
}

function snippet(content: string): string {
  const one = content.replace(/\s+/g, ' ').trim();
  return one.length > 140 ? `${one.slice(0, 137)}...` : one;
}

export function plainDigest(report: Omit<DigestReport, 'plain'>): string {
  const lines = [
    'PostiZar week',
    `${formatDay(report.start, report.timeZone)} to ${formatDay(report.end, report.timeZone)}`,
    '',
    `Published: ${report.published}`,
    `Failed: ${report.failed}`,
    `Still scheduled: ${report.scheduled}`,
    `Waiting for your approval: ${report.awaiting}`,
    '',
  ];
  for (const row of report.byPlatform) {
    lines.push(
      `${row.label}: ${row.published} published, ${row.failed} failed, ${row.scheduled} still scheduled`
    );
  }
  if (report.failures.length) {
    lines.push('', 'Failed posts:');
    for (const failure of report.failures) {
      lines.push(`- ${failure.label}: ${failure.error || 'no detail came back'}`);
    }
  }
  if (report.clicks.length) {
    lines.push('', 'Link clicks reported:');
    for (const click of report.clicks) {
      lines.push(`- ${click.label}: ${click.total}`);
    }
  }
  if (report.mock) {
    lines.push('', 'Sample figures from mock mode. They are not live counts.');
  }
  lines.push('', 'Results vary.');
  return lines.join('\n');
}

export async function buildDigest(app: App, now = new Date()): Promise<DigestReport> {
  const range = weekRange(now);
  const posts = await app.postiz.listPosts(range.start, range.end);
  const map = new Map<string, PlatformTally>();
  const failures: DigestFailure[] = [];
  let published = 0;
  let failed = 0;
  let scheduled = 0;

  for (const post of posts) {
    const row = tallyFor(map, post.platform);
    if (post.state === 'PUBLISHED') {
      published += 1;
      row.published += 1;
    } else if (post.state === 'ERROR') {
      failed += 1;
      row.failed += 1;
      failures.push({
        platform: row.platform,
        label: row.label,
        when: post.publishDate,
        content: snippet(post.content),
        error: post.error,
      });
    } else if (post.state === 'QUEUE') {
      scheduled += 1;
      row.scheduled += 1;
    }
  }

  const analytics: DigestAnalytics[] = [];
  const clicks: { label: string; total: string }[] = [];
  let integrations: { id: string; name: string; identifier: string; disabled: boolean }[] = [];
  try {
    integrations = await app.postiz.listIntegrations();
  } catch {
    integrations = [];
  }
  for (const integration of integrations) {
    if (integration.disabled) continue;
    const label = platformLabel(integration.identifier);
    try {
      const rows = await app.postiz.analytics(integration.id, 7);
      analytics.push({
        platform: integration.identifier,
        label,
        name: integration.name,
        rows,
        note: '',
      });
      for (const figure of rows) {
        if (/click/i.test(figure.label) && figure.total) {
          clicks.push({ label: `${label} · ${figure.label}`, total: figure.total });
        }
      }
    } catch {
      analytics.push({
        platform: integration.identifier,
        label,
        name: integration.name,
        rows: [],
        note: 'Analytics were not available for this channel.',
      });
    }
  }

  const partial = {
    start: range.start,
    end: range.end,
    timeZone: app.config.timeZone,
    published,
    failed,
    scheduled,
    awaiting: app.db.count('awaiting'),
    byPlatform: [...map.values()].sort((a, b) => a.label.localeCompare(b.label)),
    failures,
    analytics,
    clicks,
    mock: app.postiz.mode === 'mock',
  };
  return { ...partial, plain: plainDigest(partial) };
}

/** Posts used only so mock mode has a week to show. Not written to Postiz. */
export function mockWeek(now: Date): RemotePost[] {
  const day = 24 * 60 * 60 * 1000;
  const iso = (ago: number) => new Date(now.getTime() - ago).toISOString();
  return [
    {
      id: 'mock-week-yt',
      content: 'Here is a new app: PostiZar. Make your content with VBI apps.',
      publishDate: iso(2 * day),
      state: 'PUBLISHED',
      error: '',
      platform: 'youtube',
      integrationId: 'mock-youtube',
      integrationName: 'View Buy It',
    },
    {
      id: 'mock-week-bsky',
      content: 'One calendar, your OK, then it goes out.',
      publishDate: iso(1 * day),
      state: 'PUBLISHED',
      error: '',
      platform: 'bluesky',
      integrationId: 'mock-bluesky',
      integrationName: 'View Buy It',
    },
    {
      id: 'mock-week-tg',
      content: 'Plan it. Approve it. Then it posts.',
      publishDate: iso(1 * day),
      state: 'ERROR',
      error: 'Telegram said the chat was not reachable.',
      platform: 'telegram',
      integrationId: 'mock-telegram',
      integrationName: 'View Buy It',
    },
    {
      id: 'mock-week-x',
      content: 'A short note that is still waiting to go out.',
      publishDate: iso(3 * 60 * 60 * 1000),
      state: 'QUEUE',
      error: '',
      platform: 'x',
      integrationId: 'mock-x',
      integrationName: 'View Buy It',
    },
  ];
}
