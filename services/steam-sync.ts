import { getAuth } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, where, type Firestore } from 'firebase/firestore';
import { gameTitle } from './game-catalogue';
import { sharedGames, type GameLog } from './game-library';
import { mergeSteamPlaytime, totalSteamPlaytime } from './steam-playtime';
import { readVnJournal, vnJournalFields, vnTrackedMinutes } from './vn-journal';

export type SteamGame = { appId: number; title: string; minutes: number };
export type SteamConnection = {
  steamId: string;
  link: string;
  autoSync: boolean;
  imported: boolean;
  lastSyncAt?: number;
  libraryFingerprint?: string | null;
  visualNovels?: number[];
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

// Exact release links verified through VNDB's Steam external IDs. Bundles and fuzzy title matches are excluded.
const steamVisualNovelIds: Partial<Record<number, string>> = {
  2396980: 'v11', 412830: 'v2002', 324160: 'v4', 303310: 'v12402', 2052410: 'v777',
};
export const steamVisualNovelId = (appId: number) => steamVisualNovelIds[appId];
export const steamImportGames = (games: SteamGame[]) => games.filter(game => !steamVisualNovelId(game.appId));
const steamNovelRef = (db: Firestore, appId: string, uid: string, id: string) => doc(db, `artifacts/${appId}/public/data/users/${uid}/animeList`, id);

function vnSteamIsCurrent(entry: Record<string, unknown>, journal: ReturnType<typeof readVnJournal>, row: SteamGame) {
  return journal.steamPlaytime?.minutes === row.minutes && entry.vnPlaytimeHours === vnTrackedMinutes(journal) / 60;
}

function steamNovelFields(entry: Record<string, unknown>, steamId: string, row: SteamGame) {
  const journal = readVnJournal(entry);
  const previous = journal.steamPlaytime;
  const include = previous?.steamId === steamId && previous.appId === row.appId ? previous.include : true;
  const { vnJournal, vnPlaytimeHours } = vnJournalFields({ ...journal, steamPlaytime: { appId: row.appId, steamId, minutes: row.minutes, include } });
  return { vnJournal, vnPlaytimeHours };
}

export async function linkSteamNovel(db: Firestore, appId: string, uid: string, connection: SteamConnection, row: SteamGame) {
  const vnId = steamVisualNovelId(row.appId);
  if (!vnId) throw new Error('This Steam release has no verified visual novel match.');
  const connectionRef = steamConnectionRef(db, appId, uid);
  const novelRef = steamNovelRef(db, appId, uid, vnId);
  const gameRef = doc(db, root(appId, uid), `game:steam:${row.appId}`);
  await runTransaction(db, async transaction => {
    const [saved, novel, game] = await Promise.all([connectionRef, novelRef, gameRef].map(ref => transaction.get(ref)));
    const current = saved.data() as SteamConnection | undefined;
    if (current?.link !== connection.link || (current.lease?.expires || 0) > Date.now()) {
      throw new Error('Steam is syncing or the connection changed. Review your library again.');
    }
    if (game.exists()) throw new Error('This Steam release already has a Games entry. Linking would count it twice.');
    const entry = novel.data();
    if (!entry) throw new Error('Save this visual novel to your AniLog library before linking its Steam playtime.');
    const journal = readVnJournal(entry);
    const previous = journal.steamPlaytime;
    const alreadyLinked = current.visualNovels?.includes(row.appId);
    const sameRelease = previous?.steamId === current.steamId && previous.appId === row.appId;
    const reviewed = sameRelease && previous.minutes > row.minutes ? { ...row, minutes: previous.minutes } : row;
    if (alreadyLinked && sameRelease && vnSteamIsCurrent(entry, journal, reviewed)) return;
    transaction.update(novelRef, steamNovelFields(entry, current.steamId, reviewed));
    transaction.update(connectionRef, { visualNovels: [...new Set([...(current.visualNovels || []), row.appId])],
      imported: true, ...(!current.imported ? { lastSyncAt: Date.now() } : {}) });
  });
}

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
    const rows = selected ?? (await steamRequest<{ games: SteamGame[] }>(db, uid, 'library', { link: connection.link })).games;
    const games = steamImportGames(rows);
    const novels = selected ? [] : rows.filter(row => activeLease.visualNovels?.includes(row.appId) && steamVisualNovelId(row.appId));
    if (!selected) fingerprint = await steamLibraryFingerprint(games);
    const gamesChanged = selected || fingerprint !== activeLease.libraryFingerprint;
    const journal = collection(db, root(appId, uid));
    const byApp = new Map(games.map(game => [`game:steam:${game.appId}`, game]));
    const current = gamesChanged ? await getDocsFromServer(selected
      ? query(journal, where('mediaType', '==', 'game'))
      : query(journal, where('steamPlaytime.steamId', '==', connection.steamId))) : { docs: [] };
    const saved = new Map(current.docs.map(item => [item.id, item.data() as GameLog] as const));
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
    if (novels.length) {
      const refs = novels.map(row => steamNovelRef(db, appId, uid, steamVisualNovelId(row.appId)));
      await runTransaction(db, async transaction => {
        const [linked, ...originals] = await Promise.all([connectionRef, ...refs].map(ref => transaction.get(ref)));
        if (linked.data()?.lease?.id !== lease.id) throw new Error('The Steam connection changed. Review the import again.');
        originals.forEach((snapshot, index) => {
          const entry = snapshot.data();
          const row = novels[index];
          if (!entry) return;
          const journal = readVnJournal(entry);
          const existing = journal.steamPlaytime;
          if (existing?.steamId !== connection.steamId || existing.appId !== row.appId || vnSteamIsCurrent(entry, journal, row)) return;
          transaction.update(snapshot.ref, steamNovelFields(entry, connection.steamId, row));
        });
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
