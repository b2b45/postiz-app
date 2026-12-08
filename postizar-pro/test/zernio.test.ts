import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approveItem, enqueue, routeFor } from '../src/approval.ts';
import { createZernio, zernioCreateBody } from '../src/zernio.ts';
import { parseWhen } from '../src/time.ts';
import { desk } from './helpers.ts';

test('the bridge stays off and, when on, asks Zernio to wait for approval', async () => {
  const off = zernioCreateBody({
    platform: 'x',
    accountId: 'acc-x',
    content: 'Hello',
    scheduledFor: '2026-12-15T22:00:00.000Z',
    idempotencyKey: 'key-1',
  });
  assert.equal(off.requiresApproval, true);
  assert.equal('publishNow' in off, false);
  assert.equal('isDraft' in off, false);
  const platforms = off.platforms as { platform: string; customContent: string }[];
  assert.equal(platforms[0].platform, 'twitter');
  assert.equal(platforms[0].customContent, 'Hello');

  const { app, close } = await desk();
  try {
    assert.equal(app.config.zernio.enabled, false);
    assert.equal(routeFor(app.config, 'tiktok'), 'postiz');
  } finally {
    close();
  }

  const seen: { url: string; method: string; body: string; auth: string }[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const headers = new Headers(init?.headers);
    seen.push({
      url: String(url),
      method: init?.method || 'GET',
      body: typeof init?.body === 'string' ? init.body : '',
      auth: headers.get('Authorization') || '',
    });
    if (String(url).endsWith('/reviews')) {
      return new Response(JSON.stringify({ id: 'z1', status: 'scheduled' }), { status: 202 });
    }
    if (init?.method === 'DELETE') return new Response('{}', { status: 200 });
    return new Response(JSON.stringify({ id: 'z1' }), { status: 201 });
  };

  const { app: live, close: closeLive } = await desk({
    ZERNIO_ENABLED: 'true',
    ZERNIO_API_KEY: 'z-key',
    ZERNIO_PLATFORMS: 'tiktok,instagram',
    ZERNIO_ACCOUNT_TIKTOK: 'acc-tiktok',
  });
  live.zernio = createZernio({
    enabled: true,
    baseUrl: 'https://zernio.com/api/v2',
    apiKey: 'z-key',
    fetchImpl,
  });
  try {
    const item = await enqueue(live, {
      platform: 'tiktok',
      caption: 'A reel. https://viewbuyit.com/postizar/',
      scheduledAt: parseWhen('2026-12-20T09:00:00+11:00', live.config.timeZone),
      campaign: 'postizar-sample',
    });
    assert.equal(item.route, 'zernio');
    assert.equal(item.remoteId, 'z1');
    assert.equal(item.status, 'awaiting');
    const create = seen[0];
    const body = JSON.parse(create.body) as {
      requiresApproval?: boolean;
      publishNow?: boolean;
      platforms: { platform: string }[];
    };
    assert.equal(body.requiresApproval, true);
    assert.equal(body.publishNow, undefined);
    assert.equal(body.platforms[0].platform, 'tiktok');
    assert.equal(create.auth, 'Bearer z-key');
    assert.match(create.url, /\/api\/v2\/posts$/);
    assert.equal(live.postiz.calls.filter((call) => call.op === 'schedule').length, 0);

    await approveItem(live, item.id);
    const review = seen.find((call) => call.url.endsWith('/reviews'));
    assert.equal(review?.method, 'POST');
    assert.deepEqual(JSON.parse(review?.body || '{}'), { decision: 'approve' });
    assert.equal(live.db.item(item.id)?.status, 'approved');
    assert.equal(live.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
  } finally {
    closeLive();
  }
});
