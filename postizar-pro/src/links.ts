import { canonicalPlatform } from './platforms.ts';

export type TagOptions = {
  platform: string;
  hosts: string[];
  source: string;
  medium: string;
  campaign: string;
  codeParam: string;
  codeValue: string;
};

export type TagResult = {
  caption: string;
  tagged: number;
};

function hostMatches(hostname: string, hosts: string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return hosts.some((raw) => {
    const want = raw
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/^\*\./, '')
      .replace(/^\./, '');
    if (!want) return false;
    return host === want || host.endsWith('.' + want);
  });
}

function splitTail(url: string): { url: string; tail: string } {
  let tail = '';
  while (url.length > 0 && /[),.;!?]$/.test(url)) {
    tail = url.slice(-1) + tail;
    url = url.slice(0, -1);
  }
  return { url, tail };
}

/**
 * Add per-platform UTM tags, and a referral or discount code when one is set,
 * to links on the configured sites. Other links are left as written.
 * A parameter that is already on the link is kept.
 */
export function tagCaption(caption: string, options: TagOptions): TagResult {
  const hosts = options.hosts.filter(Boolean);
  if (!hosts.length || !caption) return { caption, tagged: 0 };
  const source = options.source || canonicalPlatform(options.platform);
  const medium = options.medium || 'social';
  const re = /https?:\/\/[^\s<>"']+/gi;
  let tagged = 0;
  const next = caption.replace(re, (raw) => {
    const split = splitTail(raw);
    let parsed: URL;
    try {
      parsed = new URL(split.url);
    } catch {
      return raw;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return raw;
    if (!hostMatches(parsed.hostname, hosts)) return raw;
    if (!parsed.searchParams.has('utm_source') && source) {
      parsed.searchParams.set('utm_source', source);
    }
    if (!parsed.searchParams.has('utm_medium') && medium) {
      parsed.searchParams.set('utm_medium', medium);
    }
    if (!parsed.searchParams.has('utm_campaign') && options.campaign) {
      parsed.searchParams.set('utm_campaign', options.campaign);
    }
    const param = options.codeParam.trim();
    const value = options.codeValue.trim();
    if (param && value && !parsed.searchParams.has(param)) {
      parsed.searchParams.set(param, value);
    }
    tagged += 1;
    return parsed.toString() + split.tail;
  });
  return { caption: next, tagged };
}
