import type { SteamPlaytime } from './steam-playtime';
import { gameTime } from './profile';
import { FOLLOWER_ACTIVITY_AUDIENCE, recentActivityId } from './community-activity';
import { collection, doc, getDocFromServer, query, runTransaction, serverTimestamp, where, type Firestore } from 'firebase/firestore';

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
  completedAt?: string;
  shareOnProfile?: boolean;
  linkedVnId?: string;
  hiddenFromStats?: boolean;
  franchiseName?: string;
  steamPlaytime?: SteamPlaytime;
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

const journal = (db: Firestore, appId: string, uid: string) => collection(db, `artifacts/${appId}/privateUsers/${uid}/journal`);
export const gameLibraryQuery = (db: Firestore, appId: string, uid: string) => query(journal(db, appId, uid), where('mediaType', '==', 'game'));
export const sharedGames = (db: Firestore, appId: string, uid: string) => collection(db, `artifacts/${appId}/public/data/users/${uid}/sharedGames`);

export async function gameSharingAvailable(db: Firestore, appId: string, uid: string, id: string) {
  try {
    await getDocFromServer(doc(sharedGames(db, appId, uid), id));
    return true;
  } catch {
    return false;
  }
}

export async function loadGameLog(db: Firestore, appId: string, uid: string, id: string) {
  const snapshot = await getDocFromServer(doc(journal(db, appId, uid), id));
  return snapshot.exists() ? snapshot.data() as GameLog : null;
}

export function gameActivity(previous: GameLog | null, next: GameLog) {
  if (!previous) return { type: 'add', context: `added ${next.status === 'planned' ? 'to planned games' : 'to their games'}` };
  if (next.status === 'completed' && previous.status !== 'completed') return { type: 'status_change', context: 'completed' };
  const addedMinutes = next.playtimeMinutes - previous.playtimeMinutes;
  if (addedMinutes > 0) return { type: 'progress', context: `played ${gameTime(addedMinutes)} of` };
  if (next.status !== previous.status) {
    const context = { playing: 'started playing', completed: 'completed', planned: 'added to planned games', paused: 'paused', dropped: 'dropped', replaying: 'started replaying' };
    return { type: 'status_change', context: context[next.status] };
  }
  if (next.score > 0 && next.score !== previous.score) return { type: 'rate', context: `rated ${next.score}/10` };
  return null;
}

export async function saveGameLog(db: Firestore, appId: string, uid: string, id: string, baseline: GameLog | null, next: GameLog | null,
  options: { imageUrl?: string; username?: string; postActivity?: boolean } = {}) {
  const ref = doc(journal(db, appId, uid), id);
  const published = doc(sharedGames(db, appId, uid), id);
  const root = collection(db, `artifacts/${appId}/public/data/activity`);
  const activity = options.postActivity && next ? gameActivity(baseline, next) : null;
  const activityRef = activity ? doc(root, recentActivityId(doc(root).id)) : null;
  await runTransaction(db, async transaction => {
    const current = (await transaction.get(ref)).data();
    if (current?.linkedVnId) throw new Error('This game changed elsewhere. Its time is now linked to a visual novel.');
    if ((current?.updatedAt ?? null) !== (baseline?.updatedAt ?? null)) {
      throw new Error('This game changed elsewhere. Reload the log before trying again.');
    }
    const updatedAt = Math.max(Date.now(), (baseline?.updatedAt || 0) + 1);
    if (next) transaction.set(ref, { ...next, updatedAt });
    else transaction.delete(ref);

    if (next?.shareOnProfile && !next.hiddenFromStats) {
      const { title, mediaType, status, score, playtimeMinutes, completedAt } = next;
      transaction.set(published, { title, mediaType, status, score, playtimeMinutes, updatedAt, ...(next.franchiseName ? { franchiseName: next.franchiseName } : {}), ...(completedAt ? { completedAt } : {}) });
    } else if (current?.shareOnProfile) transaction.delete(published);

    if (activityRef) transaction.set(activityRef, {
      ...activity, userId: uid, username: options.username || 'AniLog member',
      animeTitle: next!.title, animeKitsuId: id, animeImageUrl: options.imageUrl || '',
      audience: FOLLOWER_ACTIVITY_AUDIENCE, sharedBy: uid, timestamp: serverTimestamp(),
    });
  });
}
