import { useEffect, useState } from 'react';
import { collection, doc, getDocsFromServer, onSnapshot, writeBatch } from 'firebase/firestore';
import { publicLibraryEntry, type SharedFillerSelection } from '../services/profile-identity';

export function usePublicLibrary(db: any, appId: string, uid: string, publishReadingTime = true) {
  const [attempt, setAttempt] = useState(0);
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
    let initialized = false;
    const rowsById = new Map<string, any>();
    const catalogueById = new Map<string, any>();
    const pending = new Set<string>();
    let selections = new Map<string, SharedFillerSelection>();
    const base = `artifacts/${appId}/public/data/users/${uid}`;
    const unsubscribe = onSnapshot(collection(db, `${base}/animeList`), { includeMetadataChanges: true }, snapshot => {
      if (!active) return;
      // An acknowledgement can be metadata-only. Remember every changed ID until
      // we have a server-confirmed snapshot, including local writes and rollbacks.
      const incremental = initialized && typeof snapshot.docChanges === 'function';
      if (incremental) for (const change of snapshot.docChanges()) pending.add(change.doc.id);
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      if (incremental && !pending.size) return;
      const docs = snapshot.docs;
      const dirty = incremental ? new Set(pending) : new Set([...rowsById.keys(), ...docs.map(d => d.id)]);
      initialized = true;
      pending.clear();
      for (const id of dirty) {
        rowsById.delete(id);
        catalogueById.delete(id);
      }
      for (const doc of docs) {
        if (!dirty.has(doc.id)) continue;
        const row = { ...doc.data(), id:doc.id } as Record<string, any>;
        rowsById.set(doc.id, row);
        const { title, status, mediaType, genres, favorite, score, provider, hiddenFromStats, franchiseName, imageUrl, updatedAt, anilistId } = row;
        catalogueById.set(doc.id, { id: doc.id, title, status, mediaType, genres, favorite, score, provider, hiddenFromStats, franchiseName, imageUrl, updatedAt, anilistId });
      }
      const owner = docs.map(d => rowsById.get(d.id));
      setCatalogue({ uid, owner, entries: docs.map(d => catalogueById.get(d.id)) });
      const patch = new Map([...dirty].map(id => [id, rowsById.get(id)]));
      queue = queue.catch(() => {}).then(async () => {
        if (!active) return;
        const reconcile = !published;
        if (!published) {
          const existing = await getDocsFromServer(collection(db, `${base}/publicLibrary`));
          published = new Map(existing.docs.map(d => [d.id, d.data()]));
        }
        if (!active) return;
        const rows = (reconcile ? owner : [...patch.values()]).filter(d => d && !d.hiddenFromStats).map(d => ({ id: d.id, entry: { kitsuId: d.id, ...d } }));
        const old = published;
        const project = (includeFiller: boolean) => new Map(rows.map(({ id, entry }) => [id, publicLibraryEntry(entry, includeFiller)]));
        const sync = async (desired: Map<string, Record<string, any>>) => {
          const changes: { id: string; data?: Record<string, any> }[] = [];
          for (const [id, data] of desired) if (JSON.stringify(Object.entries(data).sort()) !== JSON.stringify(Object.entries(old.get(id) || {}).sort())) changes.push({ id, data });
          for (const id of reconcile ? old.keys() : dirty) if (old.has(id) && !desired.has(id)) changes.push({ id });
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
        const byId = reconcile ? new Map<string, SharedFillerSelection>() : new Map(selections);
        for (const id of dirty) byId.delete(id);
        for (const [id, entry] of fullProjection) {
          if (entry.readingTimeHours) byId.set(id, { readingTimeHours: entry.readingTimeHours });
          if (entry.skippedAnimeFiller) byId.set(id, {
            skippedAnimeFiller: entry.skippedAnimeFiller,
            skipFillerOnRewatches: entry.skipFillerOnRewatches,
          });
        }
        selections = byId;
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
  }, [db, appId, uid, publishReadingTime, attempt]);
  return { retry: () => setAttempt(value => value + 1), error, owner: db && uid && catalogue?.uid === uid ? catalogue.owner : null, catalogue: db && uid && catalogue?.uid === uid ? catalogue.entries : null, filler: db && uid && filler?.uid === uid ? filler.byId : null };
}
