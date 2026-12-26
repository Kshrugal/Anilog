// Only bump the sequence for a major release. Copy edits and hotfixes keep it.
export const latestRelease: {
  sequence: number;
  month: string;
  title: string;
  changes: { icon: 'search' | 'time' | 'fix' | 'new' | 'game' | 'stats'; title: string; text: string }[];
  action?: { label: string; path: string };
} = {
  sequence: 2026122601,
  month: 'December 2026',
  title: 'A closer look at your library',
  changes: [
    { icon: 'stats', title: 'See where your hours went', text: 'Explore the titles behind each franchise total, track manga reading time and see half-point ratings in Stats.' },
    { icon: 'game', title: 'Count Steam hours once', text: 'Review older imports and see why a Steam game matches a visual novel before linking them.' },
    { icon: 'search', title: 'Pick what’s next', text: 'Check airing dates, find related releases and revisit picks from your backlog.' },
    { icon: 'new', title: 'Jump straight to a reply', text: 'Open a notification at the conversation and return to your place in Social.' },
    { icon: 'fix', title: 'Recover missing titles', text: 'Check library issues, resume an interrupted AniList import or restore missing titles from a backup.' },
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
