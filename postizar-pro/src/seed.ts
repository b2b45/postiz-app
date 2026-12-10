import type { App } from './approval.ts';
import { enqueue } from './approval.ts';
import { mockWeek } from './digest.ts';
import { parseWhen } from './time.ts';

function dayInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** A short waiting list so mock mode can be opened and looked at. */
export async function seedDemo(app: App, now = new Date()): Promise<void> {
  if (app.db.count('awaiting') + app.db.count('approved') + app.db.count('skipped') > 0) {
    return;
  }
  const day = dayInZone(new Date(now.getTime() + 24 * 60 * 60 * 1000), app.config.timeZone);
  const posts = [
    {
      platform: 'youtube',
      when: `${day}T09:00`,
      caption:
        "Here's a new app: PostiZar.\n\nMake your content with VBI apps. Plan it, approve it, and post it from one calendar.\n\nhttps://viewbuyit.com/postizar/\n\nResults vary.",
    },
    {
      platform: 'telegram',
      when: `${day}T09:05`,
      caption:
        'Plan it. Approve it. Then it posts.\n\nhttps://viewbuyit.com/postizar/\n\nPartner link, left as written: https://example.com/keep-this',
    },
    {
      platform: 'bluesky',
      when: `${day}T09:10`,
      caption: 'One calendar, your OK, then it goes out.\nhttps://viewbuyit.com/postizar/',
    },
  ];
  const video = await app.postiz.upload({
    name: 'reel.mp4',
    bytes: Buffer.from('sample-video'),
  });
  for (const post of posts) {
    await enqueue(app, {
      platform: post.platform,
      caption: post.caption,
      scheduledAt: parseWhen(post.when, app.config.timeZone),
      packId: 'demo-reel',
      packTitle: 'Demo reel',
      campaign: 'postizar-demo',
      mediaRef: video,
      srtName: post.platform === 'youtube' ? 'demo.srt' : '',
    });
  }
}

export function seedMockWeek(app: App, now = new Date()): void {
  if (app.postiz.mode !== 'mock') return;
  for (const post of mockWeek(now)) app.postiz.remember(post);
}
