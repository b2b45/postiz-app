export const ACCENTS = ['royale', 'gold', 'green', 'yellow', 'orange', 'pink'] as const;
export type Accent = (typeof ACCENTS)[number];
export type Mode = 'light' | 'dark';

export type Look = {
  accent: Accent;
  mode: Mode;
};

export const DEFAULT_LOOK: Look = { accent: 'royale', mode: 'dark' };

export const ACCENT_LABELS: Record<Accent, string> = {
  royale: 'Royale',
  gold: 'Gold',
  green: 'Green',
  yellow: 'Yellow',
  orange: 'Burnt orange',
  pink: 'Pastel pink',
};

/** Swatch colour for the toggle. The real theme lives in CSS variables. */
export const ACCENT_SWATCH: Record<Accent, string> = {
  royale: '#6b3fa0',
  gold: '#c6a15a',
  green: '#2f7a45',
  yellow: '#e0c15a',
  orange: '#c4622d',
  pink: '#c48b9a',
};

export function parseAccent(value: string | undefined | null, fallback: Accent): Accent {
  if (value && (ACCENTS as readonly string[]).includes(value)) return value as Accent;
  return fallback;
}

export function parseMode(value: string | undefined | null, fallback: Mode): Mode {
  if (value === 'light' || value === 'dark') return value;
  return fallback;
}

export function parseLook(accent: string | undefined | null, mode: string | undefined | null, fallback: Look = DEFAULT_LOOK): Look {
  return {
    accent: parseAccent(accent, fallback.accent),
    mode: parseMode(mode, fallback.mode),
  };
}

export function lookKey(look: Look): string {
  return `${look.accent}|${look.mode}`;
}

export function lookFromKey(value: string): Look {
  const [accent, mode] = value.split('|');
  return parseLook(accent, mode, DEFAULT_LOOK);
}
