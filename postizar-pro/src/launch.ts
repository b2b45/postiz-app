import { randomUUID } from 'node:crypto';
import type { App } from './approval.ts';
import type { LaunchLeg, LaunchLegStatus, LaunchRecord, QueueItem } from './db.ts';
import { DeskError } from './errors.ts';
import { tagCaption } from './links.ts';
import { canonicalPlatform, platformLabel } from './platforms.ts';
import type { MediaRef } from './postiz.ts';

export type TierName = 'basic' | 'pro' | 'pro+';

const TIER_LIMITS: Record<TierName, number> = {
  basic: 3,
  pro: 15,
  'pro+': 40,
};

const FORMAT_RULES: Record<string, { max: number; needsMedia: boolean }> = {
  x: { max: 280, needsMedia: false },
  bluesky: { max: 300, needsMedia: false },
  instagram: { max: 2200, needsMedia: true },
  tiktok: { max: 2200, needsMedia: true },
  youtube: { max: 5000, needsMedia: true },
  telegram: { max: 4096, needsMedia: false },
  facebook: { max: 5000, needsMedia: false },
  linkedin: { max: 3000, needsMedia: false },
};

export type FanChannel = {
  id: string;
  name: string;
  platform: string;
  provider: string;
  route: 'postiz' | 'zernio';
};

export type FormatCheck = { ok: boolean; reason: string };

export type PreviewLeg = {
  channel: FanChannel;
  caption: string;
  check: FormatCheck;
  inPlan: boolean;
};

export type LaunchSource = {
  kind: 'item' | 'pack';
  id: string;
  title: string;
  scheduledAt: string;
  campaign: string;
  hasMedia: boolean;
  media: MediaRef | null;
  captionFor: (platform: string) => string;
};

export function tierOf(name: TierName): { name: TierName; limit: number; label: string } {
  const label = name === 'pro+' ? 'Pro+' : name === 'basic' ? 'Basic' : 'Pro';
  return { name, limit: TIER_LIMITS[name], label };
}

/** Mock mode treats an accepted handoff as sent. Live mode leaves it queued until the channel publishes. */
export function handoffStatus(mode: 'mock' | 'live', state: string): 'queued' | 'sent' {
  if (state === 'PUBLISHED') return 'sent';
  if (mode === 'mock') return 'sent';
  return 'queued';
}

export function checkFormat(platform: string, caption: string, hasMedia: boolean): FormatCheck {
  const id = canonicalPlatform(platform);
  const rule = FORMAT_RULES[id] || { max: 5000, needsMedia: false };
  const label = platformLabel(id);
  if (!caption.trim()) return { ok: false, reason: 'The caption is empty.' };
  if (caption.length > rule.max) {
    return {
      ok: false,
      reason: `${label} allows ${rule.max} characters. This caption is ${caption.length}.`,
    };
  }
  if (rule.needsMedia && !hasMedia) {
    return {
      ok: false,
      reason: `${label} needs a video, so this channel will be skipped or fail.`,
    };
  }
  return { ok: true, reason: '' };
}

function mediaOf(item: QueueItem): MediaRef | null {
  if (!item.mediaId || !item.mediaPath) return null;
  return { id: item.mediaId, path: item.mediaPath, name: item.mediaName || 'video.mp4' };
}

function sourceFromItems(kind: 'item' | 'pack', id: string, items: QueueItem[]): LaunchSource {
  const approved = items
    .filter((item) => item.status === 'approved')
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.platform.localeCompare(b.platform));
  const first = approved[0];
  const withMedia = approved.find((item) => item.mediaId && item.mediaPath) || first;
  return {
    kind,
    id,
    title: kind === 'pack' ? first.packTitle || first.packId || id : first.packTitle || platformLabel(first.platform),
    scheduledAt: first.scheduledAt,
    campaign: first.campaign,
    hasMedia: Boolean(withMedia.mediaId && withMedia.mediaPath),
    media: mediaOf(withMedia),
    captionFor(platform: string) {
      const match = approved.find((item) => item.platform === canonicalPlatform(platform));
      return (match || first).caption;
    },
  };
}

export function loadSource(app: App, kind: 'item' | 'pack', id: string): LaunchSource {
  if (!id) throw new DeskError('Choose an approved post or pack.');
  if (kind === 'item') {
    const item = app.db.item(id);
    if (!item) throw new DeskError('That post is not on the desk.');
    if (item.status !== 'approved') {
      throw new DeskError('Approve this post before Zar launch. Nothing goes out without approval.');
    }
    return sourceFromItems('item', id, [item]);
  }
  const rows = app.db.items().filter((item) => item.packId === id && item.status !== 'skipped');
  if (!rows.length) throw new DeskError('That pack is not on the desk.');
  if (rows.some((item) => item.status === 'awaiting')) {
    throw new DeskError('Approve every draft in this pack before Zar launch.');
  }
  if (!rows.some((item) => item.status === 'approved')) {
    throw new DeskError('Approve this pack before Zar launch. Nothing goes out without approval.');
  }
  return sourceFromItems('pack', id, rows);
}

function tagged(app: App, platform: string, caption: string, campaign: string): string {
  const code = app.db.codeFor(platform);
  return tagCaption(caption, {
    platform,
    hosts: app.db.hosts(),
    source: code?.utmSource || platform,
    medium: code?.utmMedium || 'social',
    campaign: code?.utmCampaign || campaign || app.config.defaultCampaign,
    codeParam: code?.codeParam || '',
    codeValue: code?.codeValue || '',
  }).caption;
}

export async function connectedChannels(app: App): Promise<FanChannel[]> {
  const integrations = await app.postiz.listIntegrations();
  const channels: FanChannel[] = integrations
    .filter((item) => !item.disabled && item.id)
    .map((item) => ({
      id: item.id,
      name: item.name || platformLabel(item.identifier),
      platform: canonicalPlatform(item.identifier),
      provider: item.identifier,
      route: 'postiz' as const,
    }));
  if (app.config.zernio.enabled) {
    for (const raw of app.config.zernio.platforms) {
      const platform = canonicalPlatform(raw);
      const account =
        app.config.zernio.accounts[platform] ||
        app.config.zernio.accounts[platform === 'x' ? 'twitter' : platform] ||
        '';
      if (!account) continue;
      channels.push({
        id: account,
        name: platformLabel(platform),
        platform,
        provider: platform,
        route: 'zernio',
      });
    }
  }
  channels.sort(
    (a, b) => a.platform.localeCompare(b.platform) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  );
  return channels;
}

export async function previewLaunch(
  app: App,
  kind: 'item' | 'pack',
  id: string
): Promise<{ source: LaunchSource; tierLabel: string; limit: number; legs: PreviewLeg[] }> {
  const source = loadSource(app, kind, id);
  const tier = tierOf(app.config.tier);
  const channels = await connectedChannels(app);
  const legs = channels.map((channel, index) => {
    const caption = tagged(app, channel.platform, source.captionFor(channel.platform), source.campaign);
    return {
      channel,
      caption,
      check: checkFormat(channel.platform, caption, source.hasMedia),
      inPlan: index < tier.limit,
    };
  });
  return { source, tierLabel: tier.label, limit: tier.limit, legs };
}

function planReason(tierLabel: string, limit: number): string {
  return `${tierLabel} covers ${limit} channels. This one is past the limit.`;
}

async function deliver(
  app: App,
  source: LaunchSource,
  leg: PreviewLeg
): Promise<{ status: LaunchLegStatus; reason: string; remoteId: string }> {
  if (!leg.inPlan) {
    return { status: 'failed', reason: planReason(tierOf(app.config.tier).label, tierOf(app.config.tier).limit), remoteId: '' };
  }
  if (!leg.check.ok) return { status: 'failed', reason: leg.check.reason, remoteId: '' };
  try {
    if (leg.channel.route === 'zernio') {
      const mediaUrl = source.media?.path.startsWith('http') ? source.media.path : '';
      const created = await app.zernio.createPending({
        platform: leg.channel.platform,
        accountId: leg.channel.id,
        content: leg.caption,
        scheduledFor: source.scheduledAt,
        mediaUrl: mediaUrl || undefined,
        idempotencyKey: randomUUID(),
      });
      await app.zernio.approve(created.id);
      return {
        status: handoffStatus(app.config.postizMode, 'QUEUE'),
        reason: app.config.postizMode === 'mock' ? 'Mock channel accepted it.' : 'Scheduled. Waiting for the time.',
        remoteId: created.id,
      };
    }
    const created = await app.postiz.createDraft({
      integrationId: leg.channel.id,
      provider: leg.channel.provider,
      content: leg.caption,
      date: source.scheduledAt,
      tags: [{ value: 'zar-launch', label: 'Zar launch' }],
      image: source.media,
    });
    try {
      const scheduled = await app.postiz.schedule(created.postId);
      const status = handoffStatus(app.config.postizMode, scheduled.state);
      return {
        status,
        reason: status === 'sent' ? 'Mock channel accepted it.' : 'Scheduled. Waiting for the time.',
        remoteId: created.postId,
      };
    } catch (error) {
      const reason = error instanceof DeskError ? error.message : 'The channel did not accept the post.';
      return { status: 'failed', reason, remoteId: created.postId };
    }
  } catch (error) {
    const reason = error instanceof DeskError ? error.message : 'The channel did not accept the post.';
    return { status: 'failed', reason, remoteId: '' };
  }
}

function legRow(
  launchId: string,
  preview: PreviewLeg,
  result: { status: LaunchLegStatus; reason: string; remoteId: string },
  at: string
): LaunchLeg {
  return {
    id: randomUUID(),
    launchId,
    platform: preview.channel.platform,
    channelName: preview.channel.name,
    integrationId: preview.channel.id,
    route: preview.channel.route,
    caption: preview.caption,
    status: result.status,
    reason: result.reason,
    remoteId: result.remoteId,
    createdAt: at,
    updatedAt: at,
  };
}

export async function runLaunch(app: App, kind: 'item' | 'pack', id: string): Promise<LaunchRecord & { legs: LaunchLeg[] }> {
  const preview = await previewLaunch(app, kind, id);
  if (!preview.legs.length) {
    throw new DeskError('No connected channels to launch to.');
  }
  const at = new Date().toISOString();
  const launch: LaunchRecord = {
    id: randomUUID(),
    sourceKind: kind,
    sourceId: id,
    title: preview.source.title,
    createdAt: at,
  };
  app.db.insertLaunch(launch);
  const legs: LaunchLeg[] = [];
  for (const previewLeg of preview.legs) {
    const result = await deliver(app, preview.source, previewLeg);
    const row = legRow(launch.id, previewLeg, result, at);
    app.db.insertLeg(row);
    legs.push(row);
  }
  app.db.log(launch.id, 'launched', `Zar launch: ${preview.source.title}`, at);
  return { ...launch, legs };
}

export async function retryLeg(app: App, launchId: string, legId: string): Promise<LaunchLeg> {
  const launch = app.db.launch(launchId);
  if (!launch) throw new DeskError('That launch is not on the board.');
  const existing = app.db.legs(launchId).find((leg) => leg.id === legId);
  if (!existing) throw new DeskError('That channel is not on this launch.');
  if (existing.status !== 'failed') throw new DeskError('Only a failed channel can be retried.');
  const preview = await previewLaunch(app, launch.sourceKind, launch.sourceId);
  const match = preview.legs.find(
    (leg) => leg.channel.id === existing.integrationId && leg.channel.route === existing.route
  );
  if (!match) throw new DeskError('That channel is no longer connected.');
  const at = new Date().toISOString();
  if (existing.remoteId && match.inPlan && match.check.ok && match.channel.route === 'postiz') {
    try {
      const scheduled = await app.postiz.schedule(existing.remoteId);
      const status = handoffStatus(app.config.postizMode, scheduled.state);
      const next = {
        ...existing,
        caption: match.caption,
        status,
        reason: status === 'sent' ? 'Mock channel accepted it.' : 'Scheduled. Waiting for the time.',
        updatedAt: at,
      };
      app.db.updateLeg(next);
      return next;
    } catch (error) {
      const next = {
        ...existing,
        caption: match.caption,
        status: 'failed' as const,
        reason: error instanceof DeskError ? error.message : 'The channel did not accept the post.',
        updatedAt: at,
      };
      app.db.updateLeg(next);
      return next;
    }
  }
  const result = await deliver(app, preview.source, match);
  const next = { ...existing, caption: match.caption, ...result, updatedAt: at };
  app.db.updateLeg(next);
  return next;
}

export function approvedPacks(app: App): { id: string; title: string; count: number }[] {
  const groups = new Map<string, QueueItem[]>();
  for (const item of app.db.items()) {
    if (!item.packId || item.status === 'skipped') continue;
    const list = groups.get(item.packId) || [];
    list.push(item);
    groups.set(item.packId, list);
  }
  const packs: { id: string; title: string; count: number }[] = [];
  for (const [id, items] of groups) {
    if (items.some((item) => item.status !== 'approved')) continue;
    packs.push({
      id,
      title: items[0].packTitle || id,
      count: items.length,
    });
  }
  return packs.sort((a, b) => a.title.localeCompare(b.title));
}
