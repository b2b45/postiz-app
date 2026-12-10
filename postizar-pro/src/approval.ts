import { randomUUID } from 'node:crypto';
import type { Config } from './config.ts';
import type { DeskDb, ItemRoute, QueueItem } from './db.ts';
import { DeskError } from './errors.ts';
import { tagCaption } from './links.ts';
import { canonicalPlatform, platformLabel } from './platforms.ts';
import type { Integration, MediaRef, PostizClient } from './postiz.ts';
import type { ZernioClient } from './zernio.ts';

export type App = {
  config: Config;
  db: DeskDb;
  postiz: PostizClient;
  zernio: ZernioClient;
};

export type EnqueueInput = {
  platform: string;
  caption: string;
  scheduledAt: string;
  packId?: string;
  packTitle?: string;
  campaign?: string;
  media?: { name: string; bytes: Buffer } | null;
  mediaRef?: MediaRef | null;
  srtName?: string;
  integrationId?: string;
};

export function routeFor(config: Config, platform: string): ItemRoute {
  if (!config.zernio.enabled) return 'postiz';
  const id = canonicalPlatform(platform);
  const listed = config.zernio.platforms.map((name) => canonicalPlatform(name));
  if (listed.includes(id)) return 'zernio';
  return 'postiz';
}

function findIntegration(
  list: Integration[],
  platform: string,
  explicitId?: string
): Integration | undefined {
  const enabled = list.filter((item) => !item.disabled && item.id);
  if (explicitId) {
    const chosen = enabled.find((item) => item.id === explicitId);
    if (chosen) return chosen;
  }
  const exact = enabled.find((item) => canonicalPlatform(item.identifier) === platform);
  if (exact) return exact;
  return enabled.find((item) => item.identifier.startsWith(platform + '-'));
}

function zernioAccount(config: Config, platform: string): string {
  const accounts = config.zernio.accounts;
  return accounts[platform] || accounts[zernioName(platform)] || '';
}

function zernioName(platform: string): string {
  return platform === 'x' ? 'twitter' : platform;
}

function applyTags(
  app: App,
  platform: string,
  caption: string,
  campaign: string
): { caption: string; tagged: number } {
  const code = app.db.codeFor(platform);
  const sheetCampaign = code?.utmCampaign || '';
  return tagCaption(caption, {
    platform,
    hosts: app.db.hosts(),
    source: code?.utmSource || platform,
    medium: code?.utmMedium || 'social',
    campaign: sheetCampaign || campaign || app.config.defaultCampaign,
    codeParam: code?.codeParam || '',
    codeValue: code?.codeValue || '',
  });
}

export async function enqueue(app: App, input: EnqueueInput): Promise<QueueItem> {
  const platform = canonicalPlatform(input.platform);
  if (!platform || !/^[a-z0-9-]{1,40}$/.test(platform)) {
    throw new DeskError('Name the platform, for example youtube or telegram.');
  }
  const caption = input.caption.replace(/\r\n/g, '\n').trim();
  if (!caption) throw new DeskError('The caption is empty.');
  if (caption.length > 10000) {
    throw new DeskError('That caption is longer than 10,000 characters.');
  }
  const tagged = applyTags(app, platform, caption, input.campaign || '');
  const now = new Date().toISOString();
  const route = routeFor(app.config, platform);
  const item: QueueItem = {
    id: randomUUID(),
    packId: input.packId || '',
    packTitle: input.packTitle || '',
    campaign: input.campaign || '',
    platform,
    provider: platform,
    integrationId: '',
    integrationName: '',
    caption,
    taggedCaption: tagged.caption,
    scheduledAt: input.scheduledAt,
    mediaId: input.mediaRef?.id || '',
    mediaPath: input.mediaRef?.path || '',
    mediaName: input.mediaRef?.name || input.media?.name || '',
    srtName: input.srtName || '',
    remoteId: '',
    route,
    status: 'awaiting',
    note: '',
    createdAt: now,
    updatedAt: now,
  };

  if (route === 'zernio') {
    const accountId = zernioAccount(app.config, platform);
    if (!accountId) {
      item.note = `Zernio is on for ${platformLabel(platform)}, but no account id is set. Nothing was sent.`;
    } else {
      const mediaUrl =
        item.mediaPath.startsWith('https://') || item.mediaPath.startsWith('http://')
          ? item.mediaPath
          : '';
      const created = await app.zernio.createPending({
        platform,
        accountId,
        content: item.taggedCaption,
        scheduledFor: item.scheduledAt,
        mediaUrl: mediaUrl || undefined,
        idempotencyKey: item.id,
      });
      item.remoteId = created.id;
      item.note = 'Waiting in Zernio until you approve. It is not scheduled yet.';
    }
  } else {
    const integrations = await app.postiz.listIntegrations();
    const match = findIntegration(integrations, platform, input.integrationId);
    if (!match) {
      const listed = app.config.zernio.platforms
        .map((name) => canonicalPlatform(name))
        .includes(platform);
      const bridge = listed
        ? ' The Zernio bridge is off. Turn it on, with an account id, to send this platform there.'
        : '';
      item.note = `No connected Postiz channel for ${platformLabel(platform)}.${bridge} Nothing was sent.`;
    } else {
      let media = input.mediaRef || null;
      if (!media && input.media) {
        media = await app.postiz.upload(input.media);
        item.mediaId = media.id;
        item.mediaPath = media.path;
        item.mediaName = media.name;
      }
      const created = await app.postiz.createDraft({
        integrationId: match.id,
        provider: match.identifier,
        content: item.taggedCaption,
        date: item.scheduledAt,
        tags: tagsFor(item),
        image: media,
      });
      item.remoteId = created.postId;
      item.integrationId = match.id;
      item.integrationName = match.name;
      item.provider = match.identifier;
      item.note = 'Draft only. Not scheduled.';
    }
  }

  app.db.insertItem(item);
  app.db.log(item.id, 'queued', `${platformLabel(platform)} is waiting`, now);
  return item;
}

function tagsFor(item: QueueItem): { value: string; label: string }[] {
  const tags = [{ value: 'awaiting-ok', label: 'awaiting-OK' }];
  if (item.packId) tags.push({ value: item.packId, label: item.packTitle || item.packId });
  return tags;
}

function mustAwaiting(app: App, id: string): QueueItem {
  const item = app.db.item(id);
  if (!item) throw new DeskError('That item is not on the list.');
  if (item.status === 'approved') throw new DeskError('This one is already approved.');
  if (item.status === 'skipped') {
    throw new DeskError('This one was skipped. Put it back on the list before approving.');
  }
  return item;
}

export async function approveItem(app: App, id: string): Promise<QueueItem> {
  const item = mustAwaiting(app, id);
  if (!item.remoteId) {
    throw new DeskError(item.note || 'There is no draft to approve yet.');
  }
  if (item.route === 'zernio') {
    await app.zernio.approve(item.remoteId);
    item.note = 'Approved. Zernio will publish it at the scheduled time.';
  } else {
    const result = await app.postiz.schedule(item.remoteId);
    if (result.state && result.state !== 'QUEUE') {
      throw new DeskError(`Postiz left this post as ${result.state}, not scheduled.`);
    }
    item.note = 'Approved. It is scheduled in the PostiZar engine.';
  }
  item.status = 'approved';
  item.updatedAt = new Date().toISOString();
  app.db.updateItem(item);
  app.db.log(item.id, 'approved', item.note, item.updatedAt);
  return item;
}

export async function skipItem(app: App, id: string): Promise<QueueItem> {
  const item = mustAwaiting(app, id);
  item.status = 'skipped';
  item.note = 'Skipped. It was not scheduled.';
  item.updatedAt = new Date().toISOString();
  app.db.updateItem(item);
  app.db.log(item.id, 'skipped', item.note, item.updatedAt);
  return item;
}

export async function restoreItem(app: App, id: string): Promise<QueueItem> {
  const item = app.db.item(id);
  if (!item) throw new DeskError('That item is not on the list.');
  if (item.status !== 'skipped') throw new DeskError('Only a skipped item can go back on the list.');
  item.status = 'awaiting';
  item.note = item.remoteId
    ? 'Back on the list. Still a draft.'
    : 'Back on the list. Nothing has been sent yet.';
  item.updatedAt = new Date().toISOString();
  app.db.updateItem(item);
  app.db.log(item.id, 'restored', item.note, item.updatedAt);
  return item;
}

export async function changeItem(
  app: App,
  id: string,
  input: { caption: string; scheduledAt: string }
): Promise<QueueItem> {
  const item = mustAwaiting(app, id);
  const caption = input.caption.replace(/\r\n/g, '\n').trim();
  if (!caption) throw new DeskError('The caption is empty.');
  if (caption.length > 10000) {
    throw new DeskError('That caption is longer than 10,000 characters.');
  }
  const tagged = applyTags(app, item.platform, caption, item.campaign);
  item.caption = caption;
  item.taggedCaption = tagged.caption;
  item.scheduledAt = input.scheduledAt;

  if (item.route === 'zernio' && item.remoteId) {
    const accountId = zernioAccount(app.config, item.platform);
    if (!accountId) {
      throw new DeskError('The Zernio account id is missing, so the change was not sent.');
    }
    const previous = item.remoteId;
    await app.zernio.remove(previous);
    try {
      const created = await app.zernio.createPending({
        platform: item.platform,
        accountId,
        content: item.taggedCaption,
        scheduledFor: item.scheduledAt,
        mediaUrl: item.mediaPath.startsWith('http') ? item.mediaPath : undefined,
        idempotencyKey: randomUUID(),
      });
      item.remoteId = created.id;
      item.note = 'Changed. Still waiting in Zernio. Not scheduled.';
    } catch (error) {
      item.remoteId = '';
      item.note = 'The previous Zernio draft was removed, and the new one was not saved. Save again.';
      item.updatedAt = new Date().toISOString();
      app.db.updateItem(item);
      throw error;
    }
  } else if (item.route === 'postiz' && item.remoteId) {
    await app.postiz.deletePost(item.remoteId);
    try {
      const created = await app.postiz.createDraft({
        integrationId: item.integrationId,
        provider: item.provider,
        content: item.taggedCaption,
        date: item.scheduledAt,
        tags: tagsFor(item),
        image: item.mediaId
          ? { id: item.mediaId, path: item.mediaPath, name: item.mediaName }
          : null,
      });
      item.remoteId = created.postId;
      item.note = 'Changed. Still a draft. Not scheduled.';
    } catch (error) {
      item.remoteId = '';
      item.note =
        'The previous engine draft was removed, and the new one was not saved. Save again.';
      item.updatedAt = new Date().toISOString();
      app.db.updateItem(item);
      throw error;
    }
  } else {
    item.note = 'Changed. Still waiting for a channel. Nothing was sent.';
  }

  item.status = 'awaiting';
  item.updatedAt = new Date().toISOString();
  app.db.updateItem(item);
  app.db.log(item.id, 'changed', 'Caption or time updated. Still not scheduled.', item.updatedAt);
  return item;
}
