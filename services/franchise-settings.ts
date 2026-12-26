import { deleteField, doc, runTransaction, type Firestore } from 'firebase/firestore';
import { gameEntry, type LibraryEntry } from './analytics';
import { sharedGames, sharedGameFields, type GameLog } from './game-library';

export type FranchiseChange = { hiddenFromStats: boolean } | { franchiseName: string };

// Keep the private log intact. The normal public library publisher handles
// anime, manga and novels. Games have their own atomic projection.
export async function updateFranchise(db: Firestore, appId: string, uid: string, entries: LibraryEntry[], change: FranchiseChange) {
  const base = `artifacts/${appId}`;
  if (entries.length > 250) throw new Error('Select fewer titles using the media filter.');
  await runTransaction(db, async transaction => {
    const rows = await Promise.all(entries.map(async entry => {
      const game = gameEntry(entry);
      const path = game ? `${base}/privateUsers/${uid}/journal` : `${base}/public/data/users/${uid}/animeList`;
      const ref = doc(db, path, entry.id);
      const data = (await transaction.get(ref)).data();
      if (!data || (game && (data.mediaType !== 'game' || data.linkedVnId))) throw new Error('Library changed.');
      return { game, ref, data };
    }));
    for (const { game, ref, data } of rows) {
      if (!game) {
        transaction.update(ref, change);
        continue;
      }
      const updatedAt = Math.max(Date.now(), (data.updatedAt || 0) + 1);
      const published = doc(sharedGames(db, appId, uid), ref.id);
      if ('hiddenFromStats' in change && change.hiddenFromStats) {
        transaction.update(ref, { ...change, shareOnProfile: false, updatedAt });
        if (data.shareOnProfile) transaction.delete(published);
      } else if ('hiddenFromStats' in change) {
        transaction.update(ref, { ...change, shareOnProfile:true, profileShareSource:'manual', updatedAt });
        transaction.set(published, sharedGameFields(data as GameLog,updatedAt));
      } else {
        transaction.update(ref, { ...change, updatedAt });
        if (data.shareOnProfile && 'franchiseName' in change) {
          transaction.update(published, { franchiseName: change.franchiseName || deleteField(), updatedAt });
        }
      }
    }
  });
}
