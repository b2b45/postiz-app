import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approveItem, enqueue } from '../src/approval.ts';
import { DeskError } from '../src/errors.ts';
import { launchPreview as previewPage } from '../src/html.ts';
import { checkFormat, handoffStatus, previewLaunch, retryLeg, runLaunch, tierOf } from '../src/launch.ts';
import { parseWhen } from '../src/time.ts';
import { desk } from './helpers.ts';

const when = '2026-12-20T09:00:00+11:00';

async function approvedPost(
  app: Awaited<ReturnType<typeof desk>>['app'],
  input: { platform?: string; caption: string; packId?: string; media?: boolean }
) {
  const item = await enqueue(app, {
    platform: input.platform || 'telegram',
    caption: input.caption,
    scheduledAt: parseWhen(when, app.config.timeZone),
    packId: input.packId,
    packTitle: input.packId ? 'Launch pack' : '',
    campaign: 'zar-launch',
    media: input.media ? { name: 'reel.mp4', bytes: Buffer.from('video') } : null,
  });
  return approveItem(app, item.id);
}

test('tier caps and format checks are fixed numbers', () => {
  assert.equal(tierOf('basic').limit, 3);
  assert.equal(tierOf('pro').limit, 15);
  assert.equal(tierOf('pro+').limit, 40);
  assert.equal(handoffStatus('mock', 'QUEUE'), 'sent');
  assert.equal(handoffStatus('live', 'QUEUE'), 'queued');
  assert.equal(handoffStatus('live', 'PUBLISHED'), 'sent');
  assert.equal(checkFormat('x', 'x'.repeat(281), false).ok, false);
  assert.match(checkFormat('x', 'x'.repeat(281), false).reason, /280/);
  assert.equal(checkFormat('youtube', 'Hello', false).ok, false);
  assert.match(checkFormat('youtube', 'Hello', false).reason, /video/);
  assert.equal(checkFormat('telegram', 'Hello', false).ok, true);
});

test('a text-only post warns that YouTube will be skipped', async () => {
  const { app, close } = await desk();
  try {
    const item = await approvedPost(app, { caption: 'Text only. No video.', media: false });
    app.postiz.calls.length = 0;
    const preview = await previewLaunch(app, 'item', item.id);
    const youtube = preview.legs.find((leg) => leg.channel.platform === 'youtube');
    assert.ok(youtube);
    assert.equal(youtube.check.ok, false);
    assert.equal(
      youtube.check.reason,
      'YouTube needs a video, so this channel will be skipped or fail.'
    );
    const page = previewPage(app.config, {
      title: 'Text only',
      kind: 'item',
      id: item.id,
      tierLabel: preview.tierLabel,
      limit: preview.limit,
      legs: preview.legs,
    });
    assert.match(page, /YouTube needs a video, so this channel will be skipped or fail/);
    assert.match(page, /class="note warn"/);
    assert.match(page, /Will be skipped/);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
  } finally {
    close();
  }
});

test('Zar launch refuses a post that is not approved and does not schedule it', async () => {
  const { app, close } = await desk();
  try {
    const item = await enqueue(app, {
      platform: 'telegram',
      caption: 'Still a draft.',
      scheduledAt: parseWhen(when, app.config.timeZone),
    });
    await assert.rejects(() => runLaunch(app, 'item', item.id), /Approve this post before Zar launch/);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
  } finally {
    close();
  }
});

test('mock mode fans an approved post out and stops at the Basic channel cap', async () => {
  const { app, close } = await desk({ POSTIZAR_TIER: 'basic' });
  try {
    const item = await approvedPost(app, { caption: 'One approved post for every channel.' });
    app.postiz.calls.length = 0;
    const launch = await runLaunch(app, 'item', item.id);
    const sent = launch.legs.filter((leg) => leg.status === 'sent');
    const failed = launch.legs.filter((leg) => leg.status === 'failed');
    assert.equal(sent.length, 3);
    assert.equal(failed.length, 1);
    assert.match(failed[0].reason, /Basic covers 3 channels/);
    assert.equal(failed[0].remoteId, '');
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 3);
    for (const leg of sent) {
      assert.equal(app.postiz.peek?.(leg.remoteId)?.state, 'QUEUE');
    }
  } finally {
    close();
  }
});

test('a channel that fails the format check is not sent, and a failed handoff can be retried', async () => {
  const { app, close } = await desk({ POSTIZAR_TIER: 'pro' });
  try {
    const item = await approvedPost(app, {
      caption: 'y'.repeat(281),
      media: true,
    });
    app.postiz.calls.length = 0;
    const preview = await previewLaunch(app, 'item', item.id);
    const x = preview.legs.find((leg) => leg.channel.platform === 'x');
    assert.equal(x?.check.ok, false);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);

    let refuse = true;
    const original = app.postiz.schedule.bind(app.postiz);
    app.postiz.schedule = async (id: string) => {
      if (refuse) throw new DeskError('The channel refused the post.');
      return original(id);
    };
    const launch = await runLaunch(app, 'item', item.id);
    const xLeg = launch.legs.find((leg) => leg.platform === 'x');
    assert.equal(xLeg?.status, 'failed');
    assert.match(xLeg?.reason || '', /280/);
    assert.equal(xLeg?.remoteId, '');
    const refused = launch.legs.filter((leg) => leg.reason === 'The channel refused the post.');
    assert.ok(refused.length >= 1);
    refuse = false;
    const retried = await retryLeg(app, launch.id, refused[0].id);
    assert.equal(retried.status, 'sent');
    assert.equal(app.postiz.peek?.(retried.remoteId)?.state, 'QUEUE');
  } finally {
    close();
  }
});

test('a pack launches only after every draft in it is approved', async () => {
  const { app, close } = await desk({ POSTIZAR_TIER: 'pro' });
  try {
    await approvedPost(app, {
      platform: 'youtube',
      caption: 'FROM-YT https://viewbuyit.com/postizar/',
      packId: 'pack-1',
      media: true,
    });
    const waiting = await enqueue(app, {
      platform: 'telegram',
      caption: 'FROM-TG',
      scheduledAt: parseWhen(when, app.config.timeZone),
      packId: 'pack-1',
      packTitle: 'Launch pack',
    });
    app.postiz.calls.length = 0;
    await assert.rejects(() => runLaunch(app, 'pack', 'pack-1'), /Approve every draft/);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
    await approveItem(app, waiting.id);
    const launch = await runLaunch(app, 'pack', 'pack-1');
    const youtube = launch.legs.find((leg) => leg.platform === 'youtube');
    const telegram = launch.legs.find((leg) => leg.platform === 'telegram');
    assert.match(youtube?.caption || '', /FROM-YT/);
    assert.match(telegram?.caption || '', /FROM-TG/);
    assert.match(youtube?.caption || '', /utm_source=youtube/);
    assert.ok(launch.legs.some((leg) => leg.status === 'sent'));
  } finally {
    close();
  }
});
