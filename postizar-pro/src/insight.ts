import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { canonicalPlatform, platformLabel } from './platforms.ts';

export const FORMATS = ['slides', 'reel', 'clip', 'long-form'] as const;
export type FormatName = (typeof FORMATS)[number];

export type LibraryPack = {
  id: string;
  title: string;
  format: FormatName;
  folder: string;
};

export type Insight = {
  gaps: { platform: string; label: string; waiting: number }[];
  unusedPacks: { id: string; title: string; format: FormatName }[];
  formats: { format: FormatName; label: string; inLibrary: number; waiting: number; suggest: boolean }[];
  prompts: string[];
};

const FORMAT_LABELS: Record<FormatName, string> = {
  slides: 'Slides',
  reel: 'Reel',
  clip: 'Clip',
  'long-form': 'Long-form',
};

export function inferFormat(input: {
  format?: string;
  hasVideo: boolean;
  videoName?: string;
  captionLength?: number;
}): FormatName {
  const named = (input.format || '').trim().toLowerCase();
  if (named === 'longform' || named === 'long form') return 'long-form';
  if ((FORMATS as readonly string[]).includes(named)) return named as FormatName;
  if (!input.hasVideo) return 'slides';
  if (/clip/i.test(input.videoName || '')) return 'clip';
  if ((input.captionLength || 0) > 500) return 'long-form';
  return 'reel';
}

/** Folders that contain pack.json, searched a few levels down. */
export function loadLibrary(dir: string): LibraryPack[] {
  if (!dir || !existsSync(dir)) return [];
  const found: LibraryPack[] = [];
  const visit = (folder: string, depth: number) => {
    let info;
    try {
      info = statSync(folder);
    } catch {
      return;
    }
    if (!info.isDirectory()) return;
    const packPath = path.join(folder, 'pack.json');
    if (existsSync(packPath)) {
      found.push(readPack(folder, packPath));
      return;
    }
    if (depth >= 3) return;
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      visit(path.join(folder, entry.name), depth + 1);
    }
  };
  visit(dir, 0);
  return found;
}

function readPack(folder: string, packPath: string): LibraryPack {
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(readFileSync(packPath, 'utf8')) as Record<string, unknown>;
  } catch {
    raw = {};
  }
  const videoName = typeof raw.video === 'string' ? raw.video : '';
  const hasVideo = Boolean(videoName) || hasMediaFile(folder);
  let captionLength = 0;
  const captions = path.join(folder, 'captions');
  if (existsSync(captions)) {
    try {
      for (const name of readdirSync(captions)) {
        if (!/\.(md|txt|json)$/i.test(name)) continue;
        captionLength += readFileSync(path.join(captions, name), 'utf8').length;
      }
    } catch {
      captionLength = 0;
    }
  }
  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : path.basename(folder);
  const title =
    typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : id;
  return {
    id,
    title,
    format: inferFormat({
      format: typeof raw.format === 'string' ? raw.format : '',
      hasVideo,
      videoName,
      captionLength,
    }),
    folder,
  };
}

function hasMediaFile(folder: string): boolean {
  try {
    return readdirSync(folder).some((name) => /\.(mp4|mov|webm|m4v)$/i.test(name));
  } catch {
    return false;
  }
}

export function contentInsight(input: {
  sheetPlatforms: string[];
  waiting: { platform: string; packId?: string }[];
  usedPackIds: string[];
  library: LibraryPack[];
}): Insight {
  const sheet = [...new Set(input.sheetPlatforms.map((name) => canonicalPlatform(name)).filter(Boolean))];
  const counts = new Map<string, number>();
  for (const platform of sheet) counts.set(platform, 0);
  for (const item of input.waiting) {
    const platform = canonicalPlatform(item.platform);
    counts.set(platform, (counts.get(platform) || 0) + 1);
  }
  const gaps = [...counts.entries()]
    .filter(([, waiting]) => waiting === 0)
    .map(([platform, waiting]) => ({
      platform,
      label: platformLabel(platform),
      waiting,
    }));

  const used = new Set(input.usedPackIds.filter(Boolean));
  const unusedPacks = input.library
    .filter((pack) => !used.has(pack.id))
    .map((pack) => ({ id: pack.id, title: pack.title, format: pack.format }));

  const waitingFormats = new Map<FormatName, number>();
  for (const format of FORMATS) waitingFormats.set(format, 0);
  const libraryFormats = new Map<FormatName, number>();
  for (const format of FORMATS) libraryFormats.set(format, 0);
  for (const pack of input.library) {
    libraryFormats.set(pack.format, (libraryFormats.get(pack.format) || 0) + 1);
  }
  const packFormat = new Map(input.library.map((pack) => [pack.id, pack.format]));
  for (const item of input.waiting) {
    const format = item.packId ? packFormat.get(item.packId) : undefined;
    if (format) waitingFormats.set(format, (waitingFormats.get(format) || 0) + 1);
  }
  const formats = FORMATS.map((format) => ({
    format,
    label: FORMAT_LABELS[format],
    inLibrary: libraryFormats.get(format) || 0,
    waiting: waitingFormats.get(format) || 0,
    suggest: false,
  }));
  const quietest = [...formats].sort((a, b) => a.inLibrary - b.inLibrary || a.waiting - b.waiting)[0];
  if (quietest) quietest.suggest = true;

  const prompts: string[] = [];
  const empty = new Set(gaps.map((gap) => gap.platform));
  if (empty.has('youtube')) {
    prompts.push('YouTube has nothing waiting. A long-form walkthrough would give it a draft to approve.');
  }
  if (empty.has('tiktok') || empty.has('instagram')) {
    prompts.push('A vertical reel or a short clip would fill the platforms that have nothing queued.');
  }
  if (empty.has('x')) {
    prompts.push('X has nothing waiting. A short post, with the link left out, keeps that one cheaper to send.');
  }
  if ((libraryFormats.get('slides') || 0) === 0 && gaps.length) {
    prompts.push('Slides are not in the pack library yet. One tip, a few cards, then a caption, suits a quiet platform.');
  }
  if (unusedPacks.length) {
    const first = unusedPacks[0];
    prompts.push(
      `${first.title} is still in the pack library and not in the queue. Import it when you want those drafts.`
    );
  }
  if (!prompts.length) {
    prompts.push('Every platform on the sheet has something waiting. Make the next piece when one of them goes out.');
  }

  return {
    gaps,
    unusedPacks,
    formats,
    prompts: prompts.slice(0, 3),
  };
}
