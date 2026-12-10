import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { contentInsight, inferFormat, loadLibrary } from '../src/insight.ts';
import { tempDir } from './helpers.ts';

test('format follows the pack, then the files', () => {
  assert.equal(inferFormat({ format: 'slides', hasVideo: true }), 'slides');
  assert.equal(inferFormat({ format: 'long form', hasVideo: false }), 'long-form');
  assert.equal(inferFormat({ hasVideo: false }), 'slides');
  assert.equal(inferFormat({ hasVideo: true, videoName: 'tip-clip.mp4' }), 'clip');
  assert.equal(inferFormat({ hasVideo: true, videoName: 'walk.mp4', captionLength: 800 }), 'long-form');
  assert.equal(inferFormat({ hasVideo: true, videoName: 'reel.mp4', captionLength: 40 }), 'reel');
});

test('insight names empty platforms, unused packs, and a format to make', () => {
  const dir = tempDir();
  const reel = path.join(dir, 'reel');
  mkdirSync(path.join(reel, 'captions'), { recursive: true });
  writeFileSync(
    path.join(reel, 'pack.json'),
    JSON.stringify({ id: 'reel-1', title: 'Morning reel', format: 'reel', video: 'video.mp4' })
  );
  writeFileSync(path.join(reel, 'captions', 'youtube.md'), 'Short.\n');
  const slides = path.join(dir, 'slides');
  mkdirSync(path.join(slides, 'captions'), { recursive: true });
  writeFileSync(
    path.join(slides, 'pack.json'),
    JSON.stringify({ id: 'slides-1', title: 'Tip cards', format: 'slides' })
  );
  writeFileSync(path.join(slides, 'captions', 'bluesky.txt'), 'One step.\n');

  const library = loadLibrary(dir);
  assert.equal(library.length, 2);
  const insight = contentInsight({
    sheetPlatforms: ['youtube', 'x', 'tiktok'],
    waiting: [{ platform: 'youtube', packId: 'reel-1' }],
    usedPackIds: ['reel-1'],
    library,
  });
  assert.deepEqual(
    insight.gaps.map((gap) => gap.platform).sort(),
    ['tiktok', 'x']
  );
  assert.equal(insight.unusedPacks.length, 1);
  assert.equal(insight.unusedPacks[0].title, 'Tip cards');
  const suggested = insight.formats.find((format) => format.suggest);
  assert.ok(suggested);
  assert.equal(suggested?.inLibrary, 0);
  assert.match(insight.prompts.join(' '), /reel|clip|X has nothing waiting/);
});
