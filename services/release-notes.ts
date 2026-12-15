// Only bump the sequence for a major release. Copy edits and hotfixes keep it.
export const latestRelease: {
  sequence: number;
  month: string;
  title: string;
  changes: { icon: 'search' | 'time' | 'fix' | 'new'; title: string; text: string }[];
  action?: { label: string; path: string };
} = {
  sequence: 2026121501,
  month: 'December 2026',
  title: 'Visual novels on Steam',
  changes: [
    { icon: 'search', title: 'Find a VN by its Steam release', text: 'Search by name or paste a Steam store link into Discover.' },
    { icon: 'time', title: 'Choose your playtime', text: 'Sync Steam hours or use your journal total. You can switch back anytime.' },
    { icon: 'fix', title: 'Fixed duplicate hours', text: 'When you link a VN, only your chosen Steam edition counts in Stats and on your profile.' },
  ],
  action: { label: 'Steam settings', path: '/profile?section=steam' },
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
