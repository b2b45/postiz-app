import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createHttpServer } from '../src/server.ts';
import { desk } from './helpers.ts';

test('the side menu lists every section and the theme choice stays', async () => {
  const { app, close } = await desk({}, true);
  const server = createHttpServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const home = await fetch(base + '/').then((res) => res.text());
    for (const heading of ['Create', 'Schedule', 'Channels', 'Results', 'Account', 'Guide']) {
      assert.match(home, new RegExp(`<h2>${heading}</h2>`));
    }
    for (const label of [
      'Compose',
      'Zar launch',
      'Queue',
      'Calendar',
      'Connected channels',
      'Launch board',
      'Logs',
      'Plan and tier',
      'Settings',
      'How it works',
      'What it does for me',
      'Use cases',
    ]) {
      assert.match(home, new RegExp(`>${label}</a>`));
    }
    assert.match(home, /class="edge-toggle"/);
    assert.match(home, /aria-label="Switch to Day"/);
    assert.match(home, /aria-controls="side"/);
    assert.match(home, /Nothing posts until you approve it/);

    const settings = await fetch(base + '/settings').then((res) => res.text());
    for (const accent of ['Royale', 'Gold', 'Green', 'Yellow', 'Burnt orange', 'Pastel pink']) {
      assert.match(settings, new RegExp(accent));
    }
    assert.match(settings, /name="mode" value="light"/);
    assert.match(settings, /name="mode" value="dark"/);

    const how = await fetch(base + '/how').then((res) => res.text());
    assert.match(how, /Connect channels/);
    assert.match(how, /Zar launch/);
    assert.match(how, /aria-current="page"/);

    const forMe = await fetch(base + '/for-me').then((res) => res.text());
    assert.match(forMe, /What it does for me/);
    assert.match(forMe, /Results vary/);
    assert.match(forMe, /Pro\+/);
    assert.doesNotMatch(forMe, /income|guaranteed followers|you will earn/i);

    const cases = await fetch(base + '/use-cases').then((res) => res.text());
    assert.match(cases, /partner blogger/i);
    assert.match(cases, /weekly offer/);
    assert.match(cases, /we may earn a commission/);
    assert.match(cases, /one video/);
    assert.match(cases, /Pro\+/);
    assert.match(cases, /Results vary/);
    assert.match(cases, /\/assets\/use-cases\/compose\.png/);

    const saved = await fetch(base + '/theme', {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ accent: 'gold', mode: 'light', next: '/settings' }).toString(),
    });
    const jar = saved.headers
      .getSetCookie()
      .map((line) => line.split(';')[0])
      .join('; ');
    const again = await fetch(base + '/settings', { headers: { cookie: jar } }).then((res) => res.text());
    assert.match(again, /data-accent="gold"/);
    assert.match(again, /data-mode="light"/);
    assert.match(again, /aria-label="Switch to Night"/);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    close();
  }
});
