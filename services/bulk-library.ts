import { trackingDay, progressLimit } from './tracking';
import { deleteField, doc, runTransaction, type Firestore } from 'firebase/firestore';
import { isGameId } from './profile';

export type BulkAction = 'watching' | 'completed' | 'planned' | 'favorite' | 'unfavorite' | 'paused' | 'dropped' | 'hide';
type Selection = { id: string; updatedAt?: unknown };
const revision = (value: any) => value?.toMillis?.() ?? value ?? null;

export function bulkPatch(action: BulkAction, game: boolean, current: Record<string, any>, now: Date) {
  const updatedAt = Math.max(now.getTime(), Number(revision(current.updatedAt) || 0) + 1);
  if ((action === 'favorite' || action === 'unfavorite') && !game) return { favorite: action==='favorite', updatedAt };
  if (action === 'hide' && game) return { hiddenFromStats: true, shareOnProfile: false, updatedAt };
  if (action === 'favorite' || action === 'unfavorite' || action === 'hide') throw new Error('Invalid selection');
  const limit = action === 'completed' && !game ? progressLimit(current) : 0;
  return {
    ...(limit ? { watchedEpisodes: limit } : {}),
    updatedAt, status: game && action === 'watching' ? 'playing' : action,
    completedAt: action === 'completed' ? current.completedAt || trackingDay(now) : deleteField(),
  };
}

export async function updateSelection(db: Firestore, appId: string, uid: string, entries: Selection[], action: BulkAction) {
  if (!entries.length || entries.length > 100) throw new Error('Invalid selection size');
  const root = `artifacts/${appId}`;
  const user = `${root}/public/data/users/${uid}`;
  const now = new Date();
  return runTransaction(db, async tx => {
    const rows = await Promise.all(entries.map(async entry => {
      const game = isGameId(entry.id);
      const path = game ? `${root}/privateUsers/${uid}/journal` : `${user}/animeList`;
      const ref = doc(db, path, entry.id);
      const current = (await tx.get(ref)).data();
      if (!current || current.linkedVnId || revision(current.updatedAt) !== revision(entry.updatedAt)) throw new Error('Selection changed');
      return { ref, game, current, patch: bulkPatch(action, game, { ...current, id: ref.id }, now) };
    }));
    for (const { ref, game, current, patch } of rows) {
      tx.update(ref, patch);
      if (game && current.shareOnProfile) {
        const publicRef = doc(db, user, 'sharedGames', ref.id);
        if (action === 'hide' || current.hiddenFromStats) tx.delete(publicRef);
        else if ('status' in patch) tx.update(publicRef, { status: patch.status, updatedAt: patch.updatedAt, completedAt: patch.completedAt });
      }
    }
    // Restoring visibility requires an explicit choice in Stats.
    if (action === 'hide') return null;
    return () => runTransaction(db, async undo => {
      const snapshots = await Promise.all(rows.map(row => undo.get(row.ref)));
      if (snapshots.some((snapshot, i) => {
        const latest = snapshot.data();
        return !latest || latest.updatedAt !== rows[i].patch.updatedAt ||
          latest.shareOnProfile !== rows[i].current.shareOnProfile || latest.linkedVnId;
      })) return false;
      for (const { ref, game, current, patch } of rows) {
        const updatedAt = Math.max(Date.now(), patch.updatedAt + 1);
        const restore = (key: string) => current[key] === undefined ? deleteField() : current[key];
        undo.update(ref, { ...Object.fromEntries(Object.keys(patch).map(key => [key, restore(key)])), updatedAt });
        if (game && current.shareOnProfile && !current.hiddenFromStats) {
          undo.update(doc(db, user, 'sharedGames', ref.id), {
            status: current.status, completedAt: restore('completedAt'), updatedAt,
          });
        }
      }
      return true;
    });
  });
}
