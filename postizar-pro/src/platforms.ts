/** Canonical platform ids used on the desk, and the names Postiz uses. */

const ALIASES: Record<string, string> = {
  yt: 'youtube',
  youtube: 'youtube',
  'youtube-shorts': 'youtube',
  shorts: 'youtube',
  tg: 'telegram',
  telegram: 'telegram',
  bsky: 'bluesky',
  bluesky: 'bluesky',
  twitter: 'x',
  x: 'x',
  tiktok: 'tiktok',
  tt: 'tiktok',
  ig: 'instagram',
  instagram: 'instagram',
  'instagram-standalone': 'instagram',
  facebook: 'facebook',
  fb: 'facebook',
  linkedin: 'linkedin',
  'linkedin-page': 'linkedin',
  threads: 'threads',
  pinterest: 'pinterest',
};

const LABELS: Record<string, string> = {
  youtube: 'YouTube',
  telegram: 'Telegram',
  bluesky: 'Bluesky',
  x: 'X',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  pinterest: 'Pinterest',
};

/** Zernio's API still calls X "twitter". Other ids match. */
const ZERNIO_NAMES: Record<string, string> = {
  x: 'twitter',
};

export function canonicalPlatform(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/\s+/g, '-');
  if (!key) return '';
  return ALIASES[key] || key;
}

export function platformLabel(platform: string): string {
  const id = canonicalPlatform(platform);
  if (LABELS[id]) return LABELS[id];
  if (!id) return 'Channel';
  return id.charAt(0).toUpperCase() + id.slice(1);
}

export function zernioPlatform(platform: string): string {
  const id = canonicalPlatform(platform);
  return ZERNIO_NAMES[id] || id;
}

export const DEFAULT_LINK_PLATFORMS = [
  'youtube',
  'telegram',
  'bluesky',
  'x',
  'tiktok',
  'instagram',
];
