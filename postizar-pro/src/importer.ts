import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { App } from './approval.ts';
import { enqueue, routeFor } from './approval.ts';
import type { QueueItem } from './db.ts';
import { DeskError } from './errors.ts';
import { canonicalPlatform } from './platforms.ts';
import { parseWhen } from './time.ts';
import { unzip } from './zip.ts';

export type ImportResult = {
  items: QueueItem[];
  warnings: string[];
};

const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const POSTIZ_MEDIA_EXT = new Set(['.mp4', '.png', '.jpg', '.jpeg', '.gif', '.webp']);
const IGNORE_CAPTION = new Set(['readme', 'notice', 'license', 'licence', 'pack']);

type PackFile = { name: string; data: Buffer };

function isJunk(name: string): boolean {
  const base = name.split('/').pop() || name;
  return (
    name.startsWith('__MACOSX/') ||
    base === '.DS_Store' ||
    base.startsWith('.') ||
    base === 'Thumbs.db'
  );
}

function filesFromDir(root: string): PackFile[] {
  const realRoot = path.resolve(root);
  const out: PackFile[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      const rel = path.relative(realRoot, full).split(path.sep).join('/');
      if (isJunk(rel)) continue;
      const info = statSync(full);
      if (info.size > 200 * 1024 * 1024) {
        throw new DeskError(`${rel} is over 200 MB. This desk will not load it.`);
      }
      out.push({ name: rel, data: readFileSync(full) });
    }
  };
  walk(realRoot);
  return out;
}

function captionFromFile(name: string, data: Buffer): string {
  const text = data.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (name.toLowerCase().endsWith('.json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      throw new DeskError(`${name} is not valid JSON.`);
    }
    if (typeof parsed === 'string') return parsed.trim();
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      const value = record.caption || record.text || record.content || record.body;
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    throw new DeskError(`${name} needs a caption, text, or content field.`);
  }
  return text;
}

function stripCommonRoot(files: PackFile[]): PackFile[] {
  const names = files.map((file) => file.name.replace(/\\/g, '/').replace(/^\.\//, ''));
  const nested = names.length > 0 && names.every((name) => name.includes('/'));
  const tops = new Set(names.map((name) => name.split('/')[0]));
  if (nested && tops.size === 1) {
    const top = [...tops][0] + '/';
    return files.map((file, index) => ({
      name: names[index].slice(top.length),
      data: file.data,
    }));
  }
  return files.map((file, index) => ({ name: names[index], data: file.data }));
}

function platformFromCaptionName(name: string): string {
  const norm = name.replace(/\\/g, '/');
  const parts = norm.split('/');
  const parent = parts.length >= 2 ? parts[parts.length - 2] : '';
  const atRoot = parts.length === 1;
  if (!atRoot && parent !== 'captions') return '';
  const base = path.posix.basename(norm).replace(/\.(md|txt|json)$/i, '');
  if (IGNORE_CAPTION.has(base.toLowerCase())) return '';
  return canonicalPlatform(base);
}

function readPack(files: PackFile[], folderName: string, timeZone: string) {
  const kept = files.filter((file) => !isJunk(file.name) && !file.name.endsWith('/'));
  const packFile = kept.find((file) => path.posix.basename(file.name) === 'pack.json');
  if (!packFile) {
    throw new DeskError(
      'This pack has no pack.json. See the README for the folder layout.'
    );
  }
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(packFile.data.toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new DeskError('pack.json is not valid JSON.');
  }
  if (!raw.scheduledAt || typeof raw.scheduledAt !== 'string') {
    throw new DeskError('pack.json needs scheduledAt, for example 2026-12-10T09:00:00+11:00.');
  }
  const scheduledAt = parseWhen(raw.scheduledAt, timeZone);
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : folderName;
  const title = typeof raw.title === 'string' ? raw.title.trim() : folderName;
  const campaign = typeof raw.campaign === 'string' ? raw.campaign.trim() : '';
  const link = typeof raw.link === 'string' ? raw.link.trim() : '';
  const srtField = typeof raw.srt === 'string' ? raw.srt.trim() : '';
  const videoField = typeof raw.video === 'string' ? raw.video.trim() : '';

  const captions = kept.filter((file) => {
    if (path.posix.basename(file.name) === 'pack.json') return false;
    return /\.(md|txt|json)$/i.test(file.name) && !file.name.toLowerCase().endsWith('.srt');
  });
  const byPlatform = new Map<string, string>();
  for (const file of captions) {
    const platform = platformFromCaptionName(file.name);
    if (!platform) continue;
    const text = captionFromFile(file.name, file.data);
    if (!text) throw new DeskError(`${file.name} has no caption text.`);
    if (!byPlatform.has(platform)) byPlatform.set(platform, text);
  }

  let platforms: string[] = [];
  if (Array.isArray(raw.platforms) && raw.platforms.length) {
    platforms = raw.platforms.map((name) => canonicalPlatform(String(name))).filter(Boolean);
  } else {
    platforms = [...byPlatform.keys()];
  }
  if (!platforms.length) {
    throw new DeskError('Add a caption file per platform, or list platforms in pack.json.');
  }
  const missing = platforms.filter((platform) => !byPlatform.get(platform));
  if (missing.length) {
    throw new DeskError(
      `Missing a caption for ${missing.join(', ')}. Add captions/${missing[0]}.md (or .txt or .json).`
    );
  }

  const videos = kept.filter((file) => VIDEO_EXT.has(path.posix.extname(file.name).toLowerCase()));
  let video: PackFile | undefined;
  if (videoField) {
    video = kept.find(
      (file) =>
        file.name === videoField ||
        path.posix.basename(file.name) === videoField ||
        file.name.endsWith('/' + videoField)
    );
    if (!video) throw new DeskError(`pack.json names video "${videoField}", and that file is not in the pack.`);
  } else if (videos.length === 1) {
    video = videos[0];
  } else if (videos.length > 1) {
    throw new DeskError('This pack has more than one video. Set "video" in pack.json.');
  }

  const srts = kept.filter((file) => file.name.toLowerCase().endsWith('.srt'));
  let srtName = '';
  if (srtField) {
    const srt = kept.find(
      (file) => file.name === srtField || path.posix.basename(file.name) === srtField
    );
    if (!srt) throw new DeskError(`pack.json names subtitles "${srtField}", and that file is not in the pack.`);
    srtName = path.posix.basename(srt.name);
  } else if (srts.length) {
    srtName = path.posix.basename(srts[0].name);
  }

  return {
    id,
    title,
    campaign,
    link,
    scheduledAt,
    platforms,
    captions: byPlatform,
    video,
    srtName,
  };
}

export async function importPack(app: App, source: string | Buffer, sourceName = 'pack'): Promise<ImportResult> {
  let files: PackFile[];
  let folderName = sourceName;
  if (typeof source === 'string') {
    const resolved = path.resolve(source);
    let info;
    try {
      info = statSync(resolved);
    } catch {
      throw new DeskError(`Could not find ${source}.`);
    }
    if (info.isFile()) {
      if (!resolved.toLowerCase().endsWith('.zip')) {
        throw new DeskError('Point at a pack folder, or at a .zip of that folder.');
      }
      folderName = path.basename(resolved, '.zip');
      files = unzip(readFileSync(resolved));
    } else if (info.isDirectory()) {
      folderName = path.basename(resolved);
      files = filesFromDir(resolved);
    } else {
      throw new DeskError('Point at a pack folder, or at a .zip of that folder.');
    }
  } else {
    files = unzip(source);
  }

  const pack = readPack(stripCommonRoot(files), folderName, app.config.timeZone);
  const warnings: string[] = [];
  let mediaRef: { id: string; path: string; name: string } | null = null;
  let mediaFile: { name: string; bytes: Buffer } | null = null;

  if (pack.video) {
    const ext = path.posix.extname(pack.video.name).toLowerCase();
    const baseName = path.posix.basename(pack.video.name);
    if (!POSTIZ_MEDIA_EXT.has(ext)) {
      warnings.push(
        `${baseName} was not attached. Postiz drafts accept .mp4 (and png, jpg, gif, webp). The captions are still queued.`
      );
    } else {
      mediaFile = { name: baseName, bytes: pack.video.data };
    }
  }

  if (mediaFile) {
    const anyPostiz = pack.platforms.some(
      (platform) => routeFor(app.config, platform) === 'postiz'
    );
    if (anyPostiz) {
      mediaRef = await app.postiz.upload(mediaFile);
    } else {
      warnings.push(
        'The video was not uploaded. These platforms are set to the Zernio bridge, which needs a public https address for video.'
      );
    }
  }

  const items: QueueItem[] = [];
  for (const platform of pack.platforms) {
    let caption = pack.captions.get(platform) || '';
    if (pack.link && !/https?:\/\//i.test(caption)) {
      caption = `${caption}\n\n${pack.link}`.trim();
    }
    const item = await enqueue(app, {
      platform,
      caption,
      scheduledAt: pack.scheduledAt,
      packId: pack.id,
      packTitle: pack.title,
      campaign: pack.campaign,
      mediaRef,
      media: mediaRef ? null : mediaFile,
      srtName: pack.srtName,
    });
    items.push(item);
  }
  return { items, warnings };
}
