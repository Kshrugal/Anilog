import { collection, doc, getDocFromServer, query, runTransaction, where, type Firestore } from 'firebase/firestore';

export const gameStatuses = {
  playing: 'Playing', completed: 'Completed', planned: 'Planned',
  paused: 'Paused', dropped: 'Dropped', replaying: 'Replaying',
} as const;
type GameStatus = keyof typeof gameStatuses;

export type GameLog = {
  mediaType: 'game';
  title: string;
  status: GameStatus;
  playtimeMinutes: number;
  score: number;
  platform: string;
  notes: string;
  updatedAt: number;
};

export function gameLog(title: string, status: string, hours: string, score: number, platform: string, notes: string): GameLog {
  const playtimeMinutes = Math.round(Number(hours) * 60);
  if (!title.trim() || title.trim().length > 160) throw new Error('Enter a title of up to 160 characters.');
  if (!Object.hasOwn(gameStatuses, status)) throw new Error('Choose a tracking status.');
  if (!Number.isFinite(playtimeMinutes) || Number(hours) < 0 || Number(hours) > 100_000) throw new Error('Enter playtime between 0 and 100,000 hours.');
  if (!Number.isInteger(score * 2) || score < 0 || score > 10) throw new Error('Choose a rating from the list.');
  if (platform.trim().length > 60 || notes.length > 2000) throw new Error('Shorten the platform or notes before saving.');
  return { mediaType: 'game', title: title.trim(), status: status as GameStatus, playtimeMinutes, score,
    platform: platform.trim(), notes: notes.trim(), updatedAt: Date.now() };
}

// Game logs use the existing owner-only journal path. The public library
// projection reads animeList only, so these stay private until sharing ships.
const journal = (db: Firestore, appId: string, uid: string) => collection(db, `artifacts/${appId}/privateUsers/${uid}/journal`);
export const gameLibraryQuery = (db: Firestore, appId: string, uid: string) => query(journal(db, appId, uid), where('mediaType', '==', 'game'));

export async function loadGameLog(db: Firestore, appId: string, uid: string, id: string) {
  const snapshot = await getDocFromServer(doc(journal(db, appId, uid), id));
  return snapshot.exists() ? snapshot.data() as GameLog : null;
}

export async function saveGameLog(db: Firestore, appId: string, uid: string, id: string, baseline: GameLog | null, next: GameLog | null) {
  const ref = doc(journal(db, appId, uid), id);
  await runTransaction(db, async transaction => {
    const current = (await transaction.get(ref)).data();
    if ((current?.updatedAt ?? null) !== (baseline?.updatedAt ?? null)) {
      throw new Error('This game changed elsewhere. Reload the log before trying again.');
    }
    if (next) transaction.set(ref, { ...next, updatedAt: Math.max(Date.now(), (baseline?.updatedAt || 0) + 1) });
    else transaction.delete(ref);
  });
}
