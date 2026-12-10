import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approveItem, changeItem, enqueue, skipItem } from '../src/approval.ts';
import { parseWhen } from '../src/time.ts';
import { desk } from './helpers.ts';

const when = '2026-12-15T09:00:00+11:00';

test('approve schedules a draft and skip or change does not', async () => {
  const { app, close } = await desk();
  try {
    const item = await enqueue(app, {
      platform: 'youtube',
      caption: 'Plan it, then approve it. https://viewbuyit.com/postizar/',
      scheduledAt: parseWhen(when, app.config.timeZone),
      campaign: 'postizar-sample',
    });
    assert.equal(item.status, 'awaiting');
    assert.match(item.taggedCaption, /utm_source=youtube/);
    assert.match(item.taggedCaption, /utm_campaign=postizar-sample/);
    const drafted = app.postiz.peek?.(item.remoteId);
    assert.equal(drafted?.state, 'DRAFT');
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);

    const skipped = await enqueue(app, {
      platform: 'telegram',
      caption: 'Leave this one. https://viewbuyit.com/postizar/',
      scheduledAt: parseWhen(when, app.config.timeZone),
    });
    await skipItem(app, skipped.id);
    assert.equal(app.db.item(skipped.id)?.status, 'skipped');
    assert.equal(app.postiz.peek?.(skipped.remoteId)?.state, 'DRAFT');

    const changed = await changeItem(app, item.id, {
      caption: 'Changed copy. https://viewbuyit.com/postizar/',
      scheduledAt: parseWhen('2026-12-16T09:30:00+11:00', app.config.timeZone),
    });
    assert.notEqual(changed.remoteId, item.remoteId);
    assert.equal(app.postiz.peek?.(item.remoteId), undefined);
    assert.equal(app.postiz.peek?.(changed.remoteId)?.state, 'DRAFT');
    assert.match(changed.taggedCaption, /Changed copy/);
    assert.equal(changed.status, 'awaiting');
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);

    const approved = await approveItem(app, changed.id);
    assert.equal(approved.status, 'approved');
    assert.equal(app.postiz.peek?.(changed.remoteId)?.state, 'QUEUE');
    assert.notEqual(app.postiz.peek?.(changed.remoteId)?.state, 'PUBLISHED');
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 1);
    await assert.rejects(() => approveItem(app, changed.id), /already approved/);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 1);
  } finally {
    close();
  }
});

test('a platform with no channel stays on the desk and is not sent', async () => {
  const { app, close } = await desk();
  try {
    const item = await enqueue(app, {
      platform: 'tiktok',
      caption: 'Not connected yet. https://viewbuyit.com/postizar/',
      scheduledAt: parseWhen(when, app.config.timeZone),
    });
    assert.equal(item.remoteId, '');
    assert.match(item.note, /Nothing was sent/);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
    await assert.rejects(() => approveItem(app, item.id), /no draft|Nothing was sent|no Postiz/i);
  } finally {
    close();
  }
});
