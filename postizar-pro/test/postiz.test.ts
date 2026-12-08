import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLivePostiz, draftRequestBody } from '../src/postiz.ts';

test('drafts are created as drafts and only a status call schedules them', async () => {
  const seen: { url: string; method: string; auth: string; body: string }[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    const headers = new Headers(init?.headers);
    let body = '';
    if (typeof init?.body === 'string') body = init.body;
    seen.push({
      url: String(url),
      method: init?.method || 'GET',
      auth: headers.get('Authorization') || '',
      body,
    });
    const target = String(url);
    if (target.endsWith('/status')) {
      return new Response(JSON.stringify({ id: 'post-1', state: 'QUEUE' }), { status: 200 });
    }
    if (target.includes('/posts') && init?.method === 'POST') {
      return new Response(JSON.stringify([{ postId: 'post-1', integration: 'chan-1' }]), {
        status: 200,
      });
    }
    if (target.includes('/integrations')) {
      return new Response(
        JSON.stringify([{ id: 'chan-1', name: 'View Buy It', identifier: 'youtube', disabled: false }]),
        { status: 200 }
      );
    }
    if (target.includes('/analytics')) {
      return new Response(
        JSON.stringify([
          { label: 'Views', percentageChange: 0, data: [{ total: '3', date: '2026-12-07' }] },
        ]),
        { status: 200 }
      );
    }
    if (target.includes('/posts?')) {
      return new Response(JSON.stringify({ posts: [] }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: 'media-1', path: 'https://cdn.example/a.mp4' }), {
      status: 200,
    });
  };

  const client = createLivePostiz({
    baseUrl: 'http://127.0.0.1:4007',
    apiKey: 'org-key-not-a-bearer',
    fetchImpl,
  });
  const input = {
    integrationId: 'chan-1',
    provider: 'youtube',
    content: 'Hello https://viewbuyit.com/postizar/',
    date: '2026-12-15T22:00:00.000Z',
    tags: [{ value: 'awaiting-ok', label: 'awaiting-OK' }],
    image: null,
  };
  const body = draftRequestBody(input);
  assert.equal(body.type, 'draft');
  const posts = body.posts as { type: string }[];
  assert.equal(posts[0].type, 'draft');
  assert.equal((body as { shortLink: boolean }).shortLink, false);

  const created = await client.createDraft(input);
  assert.equal(created.postId, 'post-1');
  const create = seen.find((call) => call.method === 'POST');
  assert.ok(create);
  assert.equal(create?.auth, 'org-key-not-a-bearer');
  assert.match(create?.url || '', /\/public\/v1\/posts$/);
  const sent = JSON.parse(create?.body || '{}') as { type: string; posts: { type: string }[] };
  assert.equal(sent.type, 'draft');
  assert.equal(sent.posts[0].type, 'draft');
  assert.equal(sent.posts.some((post) => post.type === 'schedule'), false);

  const scheduled = await client.schedule('post-1');
  assert.equal(scheduled.state, 'QUEUE');
  const status = seen.find((call) => call.url.endsWith('/status'));
  assert.equal(status?.method, 'PUT');
  assert.deepEqual(JSON.parse(status?.body || '{}'), { status: 'schedule' });
  assert.equal(seen.filter((call) => call.body.includes('"now"')).length, 0);
});
