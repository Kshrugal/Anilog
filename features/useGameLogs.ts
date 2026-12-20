import { wideGameArt } from '../services/game-artwork';
import { useEffect, useState } from 'react';
import { onSnapshot, type Firestore } from 'firebase/firestore';
import { gameLibraryQuery, sharedGames, type GameLog } from '../services/game-library';
import { gameTitle } from '../services/game-catalogue';

export type GameEntry = ReturnType<typeof gameTitle> & GameLog & { kitsuId: string };
const empty: GameEntry[] = [];

export function useGameLogs(db: Firestore, appId: string, uid: string | null, shared = false) {
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setResult(null); setAttempt(value => value + 1); };
  const [result, setResult] = useState<{ uid: string; shared: boolean; entries: GameEntry[]; unavailable?: boolean } | null>(null);
  useEffect(() => {
    if (!uid || shared) return;
    const refresh = (event:CustomEvent) => {
      if (event.detail.uid !== uid) return;
      setResult(current=>current?.uid===uid && !current.shared ? {...current,entries:current.entries.map(entry=>
        entry.id!==event.detail.id ? entry : {...entry,imageUrl:event.detail.wide ? entry.bannerUrl : gameTitle(entry.id,entry.title).imageUrl})} : current);
    };
    window.addEventListener('anilog-game-art',refresh);
    return ()=>window.removeEventListener('anilog-game-art',refresh);
  },[uid,shared]);
  useEffect(() => {
    if (!db || !uid) return;
    const ref = shared ? sharedGames(db, appId, uid) : gameLibraryQuery(db, appId, uid);
    let loaded = false;
    return onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
      // Acknowledgements can be metadata-only after a local write.
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) { loaded=false; return; }
      if (loaded && !snapshot.docChanges().length) return;
      loaded = true;
      const entries = snapshot.docs.filter(item => !item.data().linkedVnId).map(item => {
        const log = item.data() as GameLog;
        const catalogue = gameTitle(item.id, log.title);
        const imageUrl = !shared && catalogue.bannerUrl && wideGameArt(uid,item.id) ? catalogue.bannerUrl : catalogue.imageUrl;
        return { ...log, ...catalogue, imageUrl, id: item.id, kitsuId: item.id, franchise: catalogue.franchise, universe: catalogue.universe };
      });
      setResult({ uid, shared, entries });
    }, () => setResult({ uid, shared, entries: empty, unavailable: true }));
  }, [appId, db, shared, uid, attempt]);
  return result?.uid === uid && result.shared === shared ? { retry, entries: result.entries, unavailable: Boolean(result.unavailable), loading: false } : { retry, entries: empty, unavailable: false, loading: Boolean(db && uid) };
}
