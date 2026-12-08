import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.ts';

export function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), 'postizar-'));
}

export async function desk(extra: Record<string, string> = {}, seed = false) {
  const dir = tempDir();
  const app = await createApp({
    env: {
      DATA_DIR: dir,
      POSTIZ_MODE: 'mock',
      TIMEZONE: 'Australia/Sydney',
      HOST: '127.0.0.1',
      PORT: '0',
      PACKS_DIR: path.join(dir, 'no-packs'),
      ...extra,
    },
    seed,
  });
  return {
    app,
    dir,
    close() {
      app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
