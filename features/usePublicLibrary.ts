import { useEffect, useState } from 'react';
import { collection, doc, getDocsFromServer, onSnapshot, writeBatch } from 'firebase/firestore';
import { publicLibraryEntry } from '../services/profile-identity';

export function usePublicLibrary(db: any, appId: string, uid: string) {
  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    if (!db || !uid) return;
    let active = true;
    let queue = Promise.resolve();
    let published: Map<string, any> | null = null;
    let publishFiller = true;
    const base = `artifacts/${appId}/public/data/users/${uid}`;
    const unsubscribe = onSnapshot(collection(db, `${base}/animeList`), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      queue = queue.catch(() => {}).then(async () => {
        if (!active) return;
        if (!published) {
          const existing = await getDocsFromServer(collection(db, `${base}/publicLibrary`));
          published = new Map(existing.docs.map(d => [d.id, d.data()]));
        }
        if (!active) return;
        const rows = snapshot.docs.map(d => ({ id: d.id, entry: { kitsuId: d.id, ...d.data() } }));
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
        const desired = project(publishFiller);
        try {
          await sync(desired);
        } catch (error) {
          // Preview can run while the shared project still uses the previous rules.
          if (!publishFiller || (error as { code?: string }).code !== 'permission-denied'
            || !rows.some(({ id }) => desired.get(id)?.skippedAnimeFiller)) throw error;
          await sync(project(false));
          publishFiller = false;
        }
        if (active) setError('');
      }).catch(() => { published = null; if (active) setError('Public library sync failed. Your private library is safe; reload to retry.'); });
    }, () => { if (active) setError('Public library sync is unavailable.'); });
    return () => { active = false; unsubscribe(); };
  }, [db, appId, uid]);
  return error;
}
