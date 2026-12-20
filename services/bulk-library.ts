import { deleteField, doc, runTransaction, type Firestore } from 'firebase/firestore';
import { isGameId } from './profile';

export type BulkAction = 'watching' | 'completed' | 'planned' | 'favorite' | 'hide';
type Selection = { id: string; updatedAt?: unknown };
const revision = (value: any) => value?.toMillis?.() ?? value ?? null;

export function bulkPatch(action: BulkAction, game: boolean, current: Record<string, any>, now: Date) {
  const updatedAt = Math.max(now.getTime(), Number(revision(current.updatedAt) || 0) + 1);
  if (action === 'favorite' && !game) return { favorite: true, updatedAt };
  if (action === 'hide' && game) return { hiddenFromStats: true, shareOnProfile: false, updatedAt };
  if (action === 'favorite' || action === 'hide') throw new Error('Invalid selection');
  const today = [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), String(now.getDate()).padStart(2,'0')].join('-');
  return {
    updatedAt, status: game && action === 'watching' ? 'playing' : action,
    completedAt: action === 'completed' ? current.completedAt || today : deleteField(),
  };
}

export async function updateSelection(db: Firestore, appId: string, uid: string, entries: Selection[], action: BulkAction) {
  if (!entries.length || entries.length > 100) throw new Error('Invalid selection size');
  const root = `artifacts/${appId}`;
  const user = `${root}/public/data/users/${uid}`;
  const now = new Date();
  await runTransaction(db, async tx => {
    const rows = await Promise.all(entries.map(async entry => {
      const game = isGameId(entry.id);
      const path = game ? `${root}/privateUsers/${uid}/journal` : `${user}/animeList`;
      const ref = doc(db, path, entry.id);
      const current = (await tx.get(ref)).data();
      if (!current || current.linkedVnId || revision(current.updatedAt) !== revision(entry.updatedAt)) throw new Error('Selection changed');
      return { ref, game, current };
    }));
    for (const { ref, game, current } of rows) {
      const patch = bulkPatch(action, game, current, now);
      tx.update(ref, patch);
      if (game && current.shareOnProfile) {
        const publicRef = doc(db, user, 'sharedGames', ref.id);
        if (action === 'hide' || current.hiddenFromStats) tx.delete(publicRef);
        else tx.update(publicRef, { status: patch.status, updatedAt: patch.updatedAt, completedAt: patch.completedAt });
      }
    }
  });
}
