// Only bump the sequence for a major release. Copy edits and hotfixes keep it.
export const latestRelease: {
  sequence: number;
  month: string;
  title: string;
  changes: { icon: 'search' | 'time' | 'fix' | 'new' | 'game' | 'stats'; title: string; text: string }[];
  action?: { label: string; path: string };
} = {
  sequence: 2026121501,
  month: 'December 2026',
  title: 'Games are here',
  changes: [
    { icon: 'game', title: 'Track games in AniLog', text: 'Build a backlog, rate games and choose which ones to share on your profile.' },
    { icon: 'time', title: 'Connect Steam', text: 'Import games quietly, sync playtime automatically or set your own hours.' },
    { icon: 'stats', title: 'Fine-tune your franchise stats', text: 'Group games with anime, manga and VNs. Rename franchises or hide titles from Stats.' },
    { icon: 'fix', title: 'Visual novels count once', text: 'Find a VN by its Steam link in Discover. Link your chosen edition to avoid counting hours twice.' },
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
