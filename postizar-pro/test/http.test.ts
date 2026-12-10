import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createHttpServer } from '../src/server.ts';
import { desk } from './helpers.ts';

test('the queue and the week page render, and approve schedules one draft', async () => {
  const { app, close } = await desk({}, true);
  const server = createHttpServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const home = await fetch(base + '/');
    const html = await home.text();
    assert.equal(home.status, 200);
    assert.match(html, /Approval queue/);
    assert.match(html, /YouTube/);
    assert.match(html, /Approve/);
    assert.match(html, /utm_source=youtube/);
    assert.match(html, /Runs on open-source software \(AGPL-3.0\)\. <a href=\"https:\/\/github.com\/b2b45\/postiz-app\"/);
    assert.match(html, /Nothing posts until you approve it/);
    assert.match(html, /data-accent="royale"/);
    assert.match(html, /data-mode="dark"/);
    assert.match(html, /Content insight/);
    assert.match(html, /What to make next/);

    const listed = (await fetch(base + '/api/queue').then((res) => res.json())) as {
      items: { id: string; platform: string; remoteId: string; caption: string }[];
    };
    const youtube = listed.items.find((item) => item.platform === 'youtube');
    assert.ok(youtube);
    const approved = await fetch(`${base}/queue/${youtube?.id}/approve`, {
      method: 'POST',
      redirect: 'manual',
    });
    assert.equal(approved.status, 303);
    assert.equal(app.postiz.peek?.(youtube?.remoteId || '')?.state, 'QUEUE');
    const after = await fetch(base + '/').then((res) => res.text());
    assert.doesNotMatch(after, /Here's a new app/);
    assert.match(after, /Telegram/);

    const digest = await fetch(base + '/digest').then((res) => res.text());
    assert.match(digest, /This week/);
    assert.match(digest, /Published/);
    assert.match(digest, /Failed/);
    assert.match(digest, /Sample figures from mock mode/);
    assert.match(digest, /not reachable/);
    assert.match(digest, /Results vary/);
    assert.match(digest, /Runs on open-source software \(AGPL-3.0\)\. <a href=\"https:\/\/github.com\/b2b45\/postiz-app\"/);

    const health = await fetch(base + '/health').then((res) => res.json());
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'mock');

    const saved = await fetch(base + '/theme', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ accent: 'gold', mode: 'light', next: '/' }).toString(),
    });
    assert.equal(saved.status, 303);
    const jar = saved.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; ');
    const themed = await fetch(base + '/', { headers: { cookie: jar } }).then((res) => res.text());
    assert.match(themed, /data-accent="gold"/);
    assert.match(themed, /data-mode="light"/);
    const again = await fetch(base + '/', { headers: { cookie: jar } }).then((res) => res.text());
    assert.match(again, /data-accent="gold"/);
    assert.match(again, /data-mode="light"/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    close();
  }
});

test('the desk runs behind a path prefix such as /pro', async () => {
  const { app, close } = await desk({ BASE_PATH: '/pro' }, true);
  const server = createHttpServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const base = 'http://127.0.0.1:' + port;
  try {
    const home = await fetch(base + '/pro/');
    const html = await home.text();
    assert.equal(home.status, 200);
    assert.match(html, /href="\/pro\/how"/);
    assert.match(html, /action="\/pro\/theme"/);
    assert.match(html, /var deskBase = "\/pro";/);
    const toggled = await fetch(base + '/pro/theme', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'next=%2Fhow&mode=light',
    });
    assert.equal(toggled.status, 303);
    assert.equal(toggled.headers.get('location'), '/pro/how');
    assert.match(String(toggled.headers.get('set-cookie')), /Path=\/pro/);
  } finally {
    server.close();
    close();
  }
});
