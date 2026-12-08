import assert from 'node:assert/strict';
import { test } from 'node:test';

test('tags viewbuyit links per platform and leaves other links alone', async () => {
  const { tagCaption } = await import('../src/links.ts');
  const { parseWhen } = await import('../src/time.ts');
  const caption =
    'See https://viewbuyit.com/postizar/ and https://www.viewbuyit.com/apps. Partner: https://example.com/keep-this.';
  const tagged = tagCaption(caption, {
    platform: 'youtube',
    hosts: ['viewbuyit.com'],
    source: 'youtube',
    medium: 'social',
    campaign: 'postizar-sample',
    codeParam: 'coupon',
    codeValue: 'PROZAP10',
  });
  assert.equal(tagged.tagged, 2);
  assert.match(tagged.caption, /viewbuyit\.com\/postizar\/\?/);
  assert.match(tagged.caption, /utm_source=youtube/);
  assert.match(tagged.caption, /utm_medium=social/);
  assert.match(tagged.caption, /utm_campaign=postizar-sample/);
  assert.match(tagged.caption, /coupon=PROZAP10/);
  assert.match(tagged.caption, /www\.viewbuyit\.com\/apps\?/);
  assert.match(tagged.caption, /https:\/\/example\.com\/keep-this\./);
  assert.doesNotMatch(tagged.caption, /example\.com\/keep-this\?/);

  const kept = tagCaption('Already tagged https://viewbuyit.com/postizar/?utm_source=keep', {
    platform: 'x',
    hosts: ['viewbuyit.com'],
    source: 'x',
    medium: 'social',
    campaign: 'launch',
    codeParam: '',
    codeValue: '',
  });
  assert.match(kept.caption, /utm_source=keep/);
  assert.match(kept.caption, /utm_medium=social/);
  assert.doesNotMatch(kept.caption, /utm_source=x/);

  const when = parseWhen('2026-12-10 09:00', 'Australia/Sydney');
  assert.equal(when, '2026-12-09T22:00:00.000Z');
});
