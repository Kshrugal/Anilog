// Only bump the sequence for a major release. Copy edits and hotfixes keep it.
export const latestRelease: {
  sequence: number;
  month: string;
  title: string;
  changes: { icon: 'search' | 'time' | 'fix' | 'new' | 'game' | 'stats'; title: string; text: string }[];
  action?: { label: string; path: string };
} = {
  sequence: 2026122001,
  month: 'December 2026',
  title: 'Your year in AniLog',
  changes: [
    { icon: 'stats', title: 'AniLog Wrapped is here', text: 'Relive your year in Stats, save a recap card and explore your most-played franchises on the map.' },
    { icon: 'search', title: 'Find your next title', text: 'Get picks based on your library, browse seasonal anime or pick something from your backlog that fits your free time.' },
    { icon: 'new', title: 'Make Home yours', text: 'Arrange your shelves, choose alternate covers where available and save a copy of your library for offline browsing.' },
    { icon: 'time', title: 'Keep a journal or share a review', text: 'Save private moments, publish reviews and compare favorites with friends.' },
    { icon: 'game', title: 'Steam imports are more selective', text: 'Sync now focuses on recognized anime franchises and visual novels. In Steam settings, choose Review older imports to clean up your list.' },
  ],
  action: { label: 'Explore Stats', path: '/stats' },
};

const seen = new Map<string, number>();
const storageKey = (uid: string) => 'anilog_release_seen_' + uid;

export function hasSeenRelease(uid: string, sequence: number) {
  if ((seen.get(uid) || 0) >= sequence) return true;
  try {
    const saved = Number(localStorage.getItem(storageKey(uid)));
    return Number.isSafeInteger(saved) && saved >= sequence;
  } catch {
    return false;
  }
}

export function markReleaseSeen(uid: string, sequence: number) {
  if (hasSeenRelease(uid, sequence)) return;
  seen.set(uid, sequence);
  try { localStorage.setItem(storageKey(uid), String(sequence)); }
  catch { /* Keep the in-memory marker when browser storage is unavailable. */ }
}
