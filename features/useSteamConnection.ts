import { useEffect, useState } from 'react';
import { onSnapshot, type Firestore } from 'firebase/firestore';
import { restoreSteamConnection, steamAvailable, steamConnectionRef, steamSyncInterval, syncSteamGames, type SteamConnection } from '../services/steam-sync';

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
    const refresh = () => {
      const now = Date.now();
      if (running || document.hidden || !navigator.onLine || now - (linked.lastSyncAt || 0) < steamSyncInterval ||
        (linked.lease?.expires || 0) > now || (linked.retryAfter || 0) > now) return;
      running = true;
      void syncSteamGames(db, appId, uid, linked, 'auto').catch(() => {
        // Connection settings expose manual retry when an automatic refresh fails.
      }).finally(() => { running = false; });
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    const interval = window.setInterval(refresh, 60 * 60_000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
      clearInterval(interval);
    };
  }, [db, appId, uid, linked]);

  return status;
}
