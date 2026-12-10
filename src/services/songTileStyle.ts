import { getSongInitialLetter, normalizeSearchText } from './songEditorHelper';

export interface SongAvatarStyle {
  letter: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

const AVATAR_PALETTE: ReadonlyArray<Omit<SongAvatarStyle, 'letter'>> = [
  {
    bgClass: 'bg-[#1db954]/15',
    textClass: 'text-[#1ed760]',
    borderClass: 'border-[#1db954]/30'
  },
  {
    bgClass: 'bg-teal-500/15',
    textClass: 'text-teal-300',
    borderClass: 'border-teal-400/30'
  },
  {
    bgClass: 'bg-sky-500/15',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-400/30'
  },
  {
    bgClass: 'bg-indigo-500/15',
    textClass: 'text-indigo-300',
    borderClass: 'border-indigo-400/30'
  },
  {
    bgClass: 'bg-violet-500/15',
    textClass: 'text-violet-300',
    borderClass: 'border-violet-400/30'
  },
  {
    bgClass: 'bg-amber-500/15',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/30'
  },
  {
    bgClass: 'bg-rose-500/15',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-400/30'
  },
  {
    bgClass: 'bg-emerald-500/15',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/30'
  }
];

/**
 * Genera un avatar tipográfico determinista por título para listas sin portadas (estilo Dark Glass / Spotify).
 */
export function getSongAvatarStyle(title: string): SongAvatarStyle {
  const normalized = normalizeSearchText(title || '');
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }

  const palette = AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  return {
    letter: getSongInitialLetter(title || ''),
    ...palette
  };
}
