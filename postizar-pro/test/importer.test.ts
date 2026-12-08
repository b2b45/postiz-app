import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { importPack } from '../src/importer.ts';
import { zipFiles } from '../src/zip.ts';
import { desk } from './helpers.ts';

const here = path.dirname(fileURLToPath(import.meta.url));

function writePack(dir: string): void {
  mkdirSync(path.join(dir, 'captions'), { recursive: true });
  writeFileSync(
    path.join(dir, 'pack.json'),
    JSON.stringify(
      {
        id: 'vbi-sample-reel',
        title: "Here's a new app",
        campaign: 'postizar-sample',
        scheduledAt: '2026-12-20T09:00:00+11:00',
        video: 'video.mp4',
        srt: 'demo.srt',
        platforms: ['youtube', 'telegram', 'bluesky', 'x'],
      },
      null,
      2
    )
  );
  writeFileSync(
    path.join(dir, 'captions', 'youtube.md'),
    "Here's a new app: PostiZar.\n\nhttps://viewbuyit.com/postizar/\n\nResults vary.\n"
  );
  writeFileSync(
    path.join(dir, 'captions', 'telegram.txt'),
    'Plan it. Approve it.\n\nhttps://viewbuyit.com/postizar/\n\nhttps://example.com/keep-this\n'
  );
  writeFileSync(
    path.join(dir, 'captions', 'bluesky.txt'),
    'One calendar, your OK.\nhttps://viewbuyit.com/postizar/\n'
  );
  writeFileSync(
    path.join(dir, 'captions', 'x.json'),
    JSON.stringify({ caption: "Here's a new app: PostiZar. https://viewbuyit.com/postizar/" })
  );
  writeFileSync(path.join(dir, 'video.mp4'), Buffer.from('sample-video'));
  writeFileSync(path.join(dir, 'demo.srt'), '1\n00:00:01,000 --> 00:00:03,000\nPostiZar\n');
}

async function expectDrafts(dir: string) {
  const { app, close } = await desk();
  try {
    const result = await importPack(app, dir);
    assert.equal(result.items.length, 4);
    assert.deepEqual(
      result.items.map((item) => item.platform).sort(),
      ['bluesky', 'telegram', 'x', 'youtube']
    );
    for (const item of result.items) {
      assert.equal(item.status, 'awaiting');
      assert.equal(item.srtName, 'demo.srt');
      assert.equal(item.mediaName, 'video.mp4');
      assert.match(item.taggedCaption, new RegExp(`utm_source=${item.platform}`));
      assert.match(item.taggedCaption, /utm_campaign=postizar-sample/);
      assert.equal(app.postiz.peek?.(item.remoteId)?.state, 'DRAFT');
    }
    const telegram = result.items.find((item) => item.platform === 'telegram');
    assert.match(telegram?.taggedCaption || '', /https:\/\/example\.com\/keep-this/);
    assert.doesNotMatch(telegram?.taggedCaption || '', /example\.com\/keep-this\?/);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'upload').length, 1);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
  } finally {
    close();
  }
}

test('a pack folder becomes one draft per platform', async () => {
  const { app, close, dir } = await desk();
  const pack = path.join(dir, 'pack');
  writePack(pack);
  try {
    await expectDrafts(pack);
  } finally {
    close();
  }
});

test('a zip of the same pack behaves the same way', async () => {
  const { close, dir } = await desk();
  try {
    const files = [
      ['pack.json', ''],
    ];
    const packDir = path.join(dir, 'inner');
    writePack(packDir);
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const collected: { name: string; data: Buffer }[] = [];
    const walk = (folder: string, prefix: string) => {
      for (const name of readdirSync(folder)) {
        const full = path.join(folder, name);
        const rel = prefix ? `${prefix}/${name}` : name;
        if (statSync(full).isDirectory()) walk(full, rel);
        else collected.push({ name: `inner/${rel}`, data: readFileSync(full) });
      }
    };
    walk(packDir, '');
    const zipped = zipFiles(collected, 'deflate');
    const stored = zipFiles(collected, 'store');
    const { app } = await desk();
    try {
      const fromDeflate = await importPack(app, zipped, 'inner');
      assert.equal(fromDeflate.items.length, 4);
      assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
    } finally {
      app.close();
    }
    const { unzip } = await import('../src/zip.ts');
    const round = unzip(stored);
    assert.equal(round.length, collected.length);
    assert.equal(round[0].data.equals(collected.find((file) => file.name === round[0].name)?.data || Buffer.from('')), true);
    void files;
    void zipped;
  } finally {
    close();
  }
});

test('a pack with a missing caption is refused', async () => {
  const { app, close, dir } = await desk();
  try {
    const pack = path.join(dir, 'bad');
    writePack(pack);
    const raw = JSON.parse(
      (await import('node:fs')).readFileSync(path.join(pack, 'pack.json'), 'utf8')
    ) as { platforms: string[] };
    raw.platforms.push('tiktok');
    writeFileSync(path.join(pack, 'pack.json'), JSON.stringify(raw));
    await assert.rejects(() => importPack(app, pack), /Missing a caption for tiktok/);
    assert.equal(app.postiz.calls.filter((call) => call.op === 'schedule').length, 0);
  } finally {
    close();
  }
});

test('the documented sample pack imports', async () => {
  const sample = path.join(here, '..', 'examples', 'sample-pack');
  await expectDrafts(sample);
});
