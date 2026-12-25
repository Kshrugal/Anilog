import { useEffect, useState } from 'react';
import { collection, doc, getDocsFromServer, onSnapshot, writeBatch } from 'firebase/firestore';
import { publicLibraryEntry, type SharedFillerSelection } from '../services/profile-identity';

export function usePublicLibrary(db: any, appId: string, uid: string, publishReadingTime = true) {
  const [error, setError] = useState('');
  const [catalogue, setCatalogue] = useState<{ uid: string; owner:any[]; entries: any[] } | null>(null);
  const [filler, setFiller] = useState<{ uid: string; byId: ReadonlyMap<string, SharedFillerSelection> } | null>(null);
  useEffect(() => {
    setError('');
    setCatalogue(null);
    if (!db || !uid) return;
    let active = true;
    let queue = Promise.resolve();
    let published: Map<string, any> | null = null;
    let publishFiller = true;
    const base = `artifacts/${appId}/public/data/users/${uid}`;
    const unsubscribe = onSnapshot(collection(db, `${base}/animeList`), { includeMetadataChanges: true }, snapshot => {
      if (!active || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      // Reuse the owner snapshot without forwarding notes, journals or private tags.
      const owner:any[]=snapshot.docs.map(row=>({...row.data(),id:row.id}));
      setCatalogue({ uid, owner, entries: owner.map(row => {
        const { title, status, mediaType, genres, favorite, score, provider, hiddenFromStats, franchiseName, imageUrl, updatedAt, anilistId } = row;
        return { id: row.id, title, status, mediaType, genres, favorite, score, provider, hiddenFromStats, franchiseName, imageUrl, updatedAt, anilistId };
      }) });
      queue = queue.catch(() => {}).then(async () => {
        if (!active) return;
        if (!published) {
          const existing = await getDocsFromServer(collection(db, `${base}/publicLibrary`));
          published = new Map(existing.docs.map(d => [d.id, d.data()]));
        }
        if (!active) return;
        const rows = owner.filter(d => !d.hiddenFromStats).map(d => ({ id: d.id, entry: { kitsuId: d.id, ...d } }));
        const old = published;
        const project = (includeFiller: boolean) => new Map(rows.map(({ id, entry }) => [id, publicLibraryEntry(entry, includeFiller)]));
        const sync = async (desired: Map<string, Record<string, any>>) => {
          const changes: { id: string; data?: Record<string, any> }[] = [];
          for (const [id, data] of desired) if (JSON.stringify(Object.entries(data).sort()) !== JSON.stringify(Object.entries(old.get(id) || {}).sort())) changes.push({ id, data });
          for (const id of old.keys()) if (!desired.has(id)) changes.push({ id });
          for (let i = 0; i < changes.length; i += 400) {
            if (!active) return;
            const group = changes.slice(i, i + 400);
            const batch = writeBatch(db);
            for (const change of group) {
              const target = doc(db, `${base}/publicLibrary/${change.id}`);
              if (change.data) batch.set(target, change.data); else batch.delete(target);
            }
            await batch.commit();
            for (const change of group) {
              if (change.data) old.set(change.id, change.data); else old.delete(change.id);
            }
          }
        };
        const fullProjection = project(true);
        const byId = new Map<string, SharedFillerSelection>();
        for (const [id, entry] of fullProjection) {
          if (entry.readingTimeHours) byId.set(id, { readingTimeHours: entry.readingTimeHours });
          if (entry.skippedAnimeFiller) byId.set(id, {
            skippedAnimeFiller: entry.skippedAnimeFiller,
            skipFillerOnRewatches: entry.skipFillerOnRewatches,
          });
        }
        setFiller(previous => {
          if (previous?.uid === uid && previous.byId.size === byId.size && [...byId].every(([id, entry]) => {
            const saved = previous.byId.get(id);
            return saved?.readingTimeHours === entry.readingTimeHours && saved?.skippedAnimeFiller === entry.skippedAnimeFiller && saved?.skipFillerOnRewatches === entry.skipFillerOnRewatches;
          })) return previous;
          return { uid, byId };
        });
        // Preview shares production rules. Keep private manga totals available to the owner
        // without adding an unsupported field to any public batch.
        const publish = (desired: typeof fullProjection) => {
          if (!publishReadingTime) for (const [id, entry] of desired) {
            if (published?.get(id)?.readingTimeHours === undefined) delete entry.readingTimeHours;
          }
          return sync(desired);
        };
        try {
          await publish(publishFiller ? fullProjection : project(false));
        } catch (error) {
          // Preview can run while the shared project still uses the previous rules.
          if (!publishFiller || (error as { code?: string }).code !== 'permission-denied'
            || !byId.size) throw error;
          await publish(project(false));
          publishFiller = false;
        }
        if (active) setError('');
      }).catch(() => { published = null; if (active) setError('Public library sync failed. Your private library is safe; reload to retry.'); });
    }, () => { if (active) {setCatalogue(null);setError('Library connection unavailable.');} });
    return () => { active = false; unsubscribe(); };
  }, [db, appId, uid, publishReadingTime]);
  return { error, owner: db && uid && catalogue?.uid === uid ? catalogue.owner : null, catalogue: db && uid && catalogue?.uid === uid ? catalogue.entries : null, filler: db && uid && filler?.uid === uid ? filler.byId : null };
}
