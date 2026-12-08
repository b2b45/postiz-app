import type { Config } from './config.ts';
import { loadConfig } from './config.ts';
import { openDb, type DeskDb } from './db.ts';
import type { PostizClient } from './postiz.ts';
import { createLivePostiz, createMockPostiz } from './postiz.ts';
import type { ZernioClient } from './zernio.ts';
import { createZernio } from './zernio.ts';
import type { App } from './approval.ts';
import { seedDemo, seedMockWeek } from './seed.ts';

export type RunningApp = App & { close: () => void };

export async function createApp(options?: {
  env?: NodeJS.ProcessEnv;
  envFile?: string | null;
  fetchImpl?: typeof fetch;
  seed?: boolean;
  now?: Date;
}): Promise<RunningApp> {
  const config: Config = loadConfig(options?.env ?? process.env, {
    envFile: options?.env ? null : options?.envFile,
  });
  const db: DeskDb = openDb(config);
  db.seedCodes(config);
  const postiz: PostizClient =
    config.postizMode === 'mock'
      ? createMockPostiz()
      : createLivePostiz({
          baseUrl: config.postizUrl,
          apiKey: config.postizApiKey,
          fetchImpl: options?.fetchImpl,
        });
  const zernio: ZernioClient = createZernio({
    enabled: config.zernio.enabled,
    baseUrl: config.zernio.baseUrl,
    apiKey: config.zernio.apiKey,
    fetchImpl: options?.fetchImpl,
  });
  const app: RunningApp = {
    config,
    db,
    postiz,
    zernio,
    close: () => db.close(),
  };
  const now = options?.now ?? new Date();
  if (config.postizMode === 'mock' && options?.seed !== false && config.seedDemo) {
    seedMockWeek(app, now);
    await seedDemo(app, now);
  }
  if (postiz.mode === 'mock' && postiz.peek) {
    for (const status of ['awaiting', 'approved'] as const) {
      for (const item of db.items(status)) {
        if (item.route !== 'postiz' || !item.remoteId || postiz.peek(item.remoteId)) continue;
        postiz.remember({
          id: item.remoteId,
          content: item.taggedCaption,
          publishDate: item.scheduledAt,
          state: status === 'approved' ? 'QUEUE' : 'DRAFT',
          error: '',
          platform: item.provider,
          integrationId: item.integrationId,
          integrationName: item.integrationName,
        });
      }
    }
  }
  return app;
}
