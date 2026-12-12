import { getAuth } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, where, type Firestore } from 'firebase/firestore';
import { gameTitle } from './game-catalogue';
import { sharedGames, type GameLog } from './game-library';
import { mergeSteamPlaytime, totalSteamPlaytime } from './steam-playtime';

export type SteamGame = { appId: number; title: string; minutes: number };
export type SteamConnection = {
  steamId: string;
  link: string;
  autoSync: boolean;
  imported: boolean;
  lastSyncAt?: number;
  libraryFingerprint?: string | null;
  retryAfter?: number;
  lease?: { id: string; expires: number };
};
export const steamSyncInterval = 6 * 60 * 60_000;
const steamConfigDoc = import.meta.env.VITE_DEPLOY_ENV === 'preview' ? 'steam-connection-preview' : 'steam-connection';
const root = (appId: string, uid: string) => `artifacts/${appId}/privateUsers/${uid}/journal`;
export const steamConnectionRef = (db: Firestore, appId: string, uid: string) => doc(db, root(appId, uid), steamConfigDoc);

let availability: Promise<boolean> | undefined;
export function steamAvailable() {
  if (!availability) availability = fetch('/api/steam/status', { signal: AbortSignal.timeout(5000) }).then(async response =>
    response.ok && (await response.json()).enabled === true).catch(() => false);
  return availability;
}

export async function steamRequest<T>(db: Firestore, uid: string, endpoint: 'connect' | 'finish' | 'library' | 'achievements', payload = {}) {
  const account = getAuth(db.app).currentUser;
  if (!account || account.isAnonymous || account.uid !== uid) throw new Error('Sign in again to use Steam.');
  const response = await fetch(`/api/steam/${endpoint}`, {
    method: 'POST', headers: { Authorization: `Bearer ${await account.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => null);
  if (getAuth(db.app).currentUser !== account) throw new Error('Your AniLog account changed. Try again.');
  if (!response.ok || !data) throw new Error(data?.error || 'Could not reach Steam. Try again.');
  return data as T;
}

export async function loadSteamAchievements(db: Firestore, appId: string, uid: string, gameId: number, steamId: string) {
  const snapshot = await getDocFromServer(steamConnectionRef(db, appId, uid));
  const connection = snapshot.data() as SteamConnection | undefined;
  if (!connection || connection.steamId !== steamId) throw new Error('Connect the Steam account used for this game in Settings.');
  return steamRequest<{ unlocked: number; total: number }>(db, uid, 'achievements', { link: connection.link, appId: gameId });
}

// Steam's ownership response does not classify media. Skip known VN releases so
// they can continue to use their separate VNDB logs and playtime controls.
const knownVisualNovels = new Set([2396980, 412830, 324160, 303310, 2052410]);
export const steamImportGames = (games: SteamGame[]) => games.filter(game => !knownVisualNovels.has(game.appId));

async function steamLibraryFingerprint(games: SteamGame[]) {
  const playtime = games.map(({ appId, minutes }) => [appId, minutes]).sort(([a], [b]) => a - b);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(playtime)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function syncSteamGames(db: Firestore, appId: string, uid: string, connection: SteamConnection, mode: 'auto' | 'manual', selected?: SteamGame[]) {
  const connectionRef = steamConnectionRef(db, appId, uid);
  const lease = { id: crypto.randomUUID(), expires: Date.now() + 5 * 60_000 };
  const activeLease = await runTransaction(db, async transaction => {
    const current = (await transaction.get(connectionRef)).data() as SteamConnection | undefined;
    const now = Date.now();
    if (current?.link !== connection.link || (current.lease?.expires || 0) > now) {
      if (mode === 'manual') throw new Error('Steam is already syncing or the connection changed. Try again shortly.');
      return false;
    }
    if (mode === 'auto' && (!current.autoSync || !current.imported || (current.retryAfter || 0) > now || now - (current.lastSyncAt || 0) < steamSyncInterval)) return false;
    // A reviewed import can be older than Steam's current snapshot, even if it only partly succeeds.
    transaction.update(connectionRef, selected ? { lease, libraryFingerprint: null } : { lease });
    return current;
  });
  if (!activeLease) return null;

  let completed = false;
  let fingerprint: string | null = null;
  try {
    const games = steamImportGames(selected ?? (await steamRequest<{ games: SteamGame[] }>(db, uid, 'library', { link: connection.link })).games);
    if (!selected) {
      fingerprint = await steamLibraryFingerprint(games);
      if (fingerprint === activeLease.libraryFingerprint) {
        completed = true;
        return 0;
      }
    }
    const journal = collection(db, root(appId, uid));
    const byApp = new Map(games.map(game => [`game:steam:${game.appId}`, game]));
    const current = await getDocsFromServer(selected
      ? query(journal, where('mediaType', '==', 'game'))
      : query(journal, where('steamPlaytime.steamId', '==', connection.steamId)));
    const saved = new Map(current.docs.map(item => [item.id, item.data() as GameLog]));
    const changes = [...byApp].filter(([id, row]) => {
      const existing = saved.get(id);
      return selected ? existing?.steamPlaytime?.steamId !== connection.steamId || existing.steamPlaytime.minutes !== row.minutes
        : existing && existing.steamPlaytime?.minutes !== row.minutes;
    });

    let changed = 0;
    for (let offset = 0; offset < changes.length; offset += 120) {
      const batch = changes.slice(offset, offset + 120);
      changed += await runTransaction(db, async transaction => {
        const linked = (await transaction.get(connectionRef)).data() as SteamConnection | undefined;
        if (linked?.lease?.id !== lease.id) throw new Error('The Steam connection changed. Review the import again.');
        const originals = await Promise.all(batch.map(([id]) => transaction.get(doc(journal, id))));
        let count = 0;
        originals.forEach((snapshot, index) => {
          const currentLog = snapshot.data() as GameLog | undefined;
          const [id, row] = batch[index];
          if (!selected && currentLog?.steamPlaytime?.steamId !== connection.steamId) return;
          if (currentLog?.steamPlaytime?.steamId === connection.steamId && currentLog.steamPlaytime.minutes === row.minutes) return;
          const source = mergeSteamPlaytime(connection.steamId, row.minutes, currentLog?.steamPlaytime, currentLog?.playtimeMinutes);
          const updatedAt = Math.max(Date.now(), (currentLog?.updatedAt || 0) + 1);
          const playtimeMinutes = totalSteamPlaytime(source);
          const log: Partial<GameLog> = currentLog ? {} : {
            mediaType: 'game', title: gameTitle(id, row.title).title, status: row.minutes ? 'paused' : 'planned',
            score: 0, platform: 'Steam', notes: '',
          };
          transaction.set(snapshot.ref, { ...log, steamPlaytime: source, playtimeMinutes, updatedAt }, { merge: true });
          if (currentLog?.shareOnProfile && playtimeMinutes !== currentLog.playtimeMinutes) {
            // Coupled with the private write. Never publish the Steam identity, source, or notes.
            transaction.update(doc(sharedGames(db, appId, uid), id), { playtimeMinutes, updatedAt });
          }
          count++;
        });
        return count;
      });
    }
    completed = true;
    return changed;
  } finally {
    await runTransaction(db, async transaction => {
      const current = (await transaction.get(connectionRef)).data() as SteamConnection | undefined;
      if (current?.lease?.id !== lease.id) return;
      transaction.update(connectionRef, completed
        ? { lease: null, lastSyncAt: Date.now(), retryAfter: 0, imported: true, libraryFingerprint: fingerprint }
        : { lease: null, retryAfter: Date.now() + 60 * 60_000 });
    });
  }
}
