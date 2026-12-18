import { useEffect, useState } from 'react';
import { onSnapshot, type Firestore } from 'firebase/firestore';
import { restoreSteamConnection, steamAvailable, steamConnectionRef, nextSteamSync, syncSteamGames, type SteamConnection } from '../services/steam-sync';

export function useSteamConnection(db: Firestore, appId: string, uid: string | null) {
  const [result, setResult] = useState<{ uid: string; available: boolean; linked?: SteamConnection | null; error?: string } | null>(null);
  useEffect(() => {
    if (!db || !uid) return;
    let active = true;
    let stop: (() => void) | undefined;
    void steamAvailable().then(available => {
      if (!active) return;
      if (!available) { setResult({ uid, available, linked: null }); return; }
      stop = onSnapshot(steamConnectionRef(db, appId, uid), snapshot => {
        setResult({ uid, available, linked: snapshot.exists() ? snapshot.data() as SteamConnection : null });
      }, () => setResult({ uid, available, linked: null, error: 'Could not read your saved Steam connection.' }));
    });
    return () => { active = false; stop?.(); };
  }, [db, appId, uid]);

  const status = result?.uid === uid ? result : null;
  const linked = status?.linked;
  useEffect(() => {
    if (!uid || !linked) return;
    if (!linked.restoredVns && !(linked.lease?.expires > Date.now())) {
      let active = true;
      void restoreSteamConnection(db, appId, uid, linked).catch(() => {
        if (active) setResult(value => value?.linked === linked ? { ...value, error: 'Could not restore Steam links. Reopen AniLog to retry.' } : value);
      });
      return () => { active = false; };
    }
    if (!linked.autoSync || !linked.imported) return;
    let running = false;
    let stopped = false;
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      if (stopped || running || document.hidden || !navigator.onLine) return;
      const delay = nextSteamSync(linked) - Date.now();
      if (delay > 0) {
        timer = window.setTimeout(refresh, Math.min(delay, 2_147_483_647));
        return;
      }
      running = true;
      void syncSteamGames(db, appId, uid, linked, 'auto').catch(() => {
        // Connection settings expose manual retry when an automatic refresh fails.
      }).finally(() => {
        running = false;
        // A connection snapshot normally replaces this effect. Back off on network failure.
        if (!stopped) timer = window.setTimeout(refresh, 60 * 60_000);
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [db, appId, uid, linked]);

  return status;
}
