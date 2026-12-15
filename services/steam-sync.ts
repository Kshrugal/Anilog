import { getAuth } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, where, type Firestore } from 'firebase/firestore';
import { gameTitle } from './game-catalogue';
import { sharedGames, type GameLog } from './game-library';
import { mergeSteamPlaytime, totalSteamPlaytime } from './steam-playtime';
import { readVnJournal, vnJournalFields, vnTotals, vnTrackedMinutes } from './vn-journal';

export type SteamGame = { appId: number; title: string; minutes: number };
export type SteamConnection = {
  steamId: string;
  link: string;
  autoSync: boolean;
  imported: boolean;
  lastSyncAt?: number;
  libraryFingerprint?: string | null;
  visualNovels?: number[];
  novelLinks?: Record<number, string>;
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
export const steamVisualNovelId = (appId: number, connection?: SteamConnection) =>
  connection?.novelLinks?.[appId] || steamVisualNovelIds[appId];
export const steamImportGames = (games: SteamGame[], connection?: SteamConnection) =>
  games.filter(game => !steamVisualNovelId(game.appId, connection));
const steamNovelRef = (db: Firestore, appId: string, uid: string, id: string) => doc(db, `artifacts/${appId}/public/data/users/${uid}/animeList`, id);

export type NovelChoice = { id: string; title: string; minutes: number; revision: number; steamApp?: number; override?: boolean };
export function savedNovelChoices(entries: Record<string, any>[]): NovelChoice[] {
  return entries.filter(entry => /^v[1-9]\d*$/.test(entry.id)).map(entry => {
    const journal = readVnJournal(entry);
    return { id: entry.id, title: entry.title || entry.id, minutes: vnTotals(journal).minutes, revision: journal.revision,
      steamApp: journal.steamPlaytime?.appId, override: journal.steamPlaytime?.override && journal.steamPlaytime.include };
  }).sort((a, b) => a.title.localeCompare(b.title));
}

// Titles only suggest choices. Only the owner's confirmation creates a link.
export function suggestNovels(rows: SteamGame[], choices: NovelChoice[], connection: SteamConnection, catalogue: Record<string, string> = {}) {
  const key = (value: string) => value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/(?:\s+remastered|\s+remaster|\s+definitive edition|\s+hd)$/i, '').replace(/[^\p{L}\p{N}]/gu, '');
  const names = new Map<string, string>();
  const existing = new Map<number, string>();
  for (const choice of choices) {
    if (choice.steamApp) existing.set(choice.steamApp, choice.id);
    const name = key(choice.title);
    if (name.length >= 4) names.set(name, names.has(name) ? '' : choice.id);
  }
  const suggestions = new Map<number, string>();
  for (const row of rows) {
    const id = existing.get(row.appId) || steamVisualNovelId(row.appId, connection) || catalogue[row.appId] || names.get(key(row.title));
    if (id) suggestions.set(row.appId, id);
  }
  return suggestions;
}

function vnSteamIsCurrent(entry: Record<string, unknown>, journal: ReturnType<typeof readVnJournal>, row: SteamGame) {
  return journal.steamPlaytime?.minutes === row.minutes && entry.vnPlaytimeHours === vnTrackedMinutes(journal) / 60;
}

function steamNovelFields(entry: Record<string, unknown>, steamId: string, row: SteamGame, confirmed = false) {
  const journal = readVnJournal(entry);
  const previous = journal.steamPlaytime;
  const { vnJournal, vnPlaytimeHours } = vnJournalFields({ ...journal, steamPlaytime: {
    appId: row.appId, steamId, minutes: row.minutes, include: confirmed || previous?.include === true,
    override: confirmed || previous?.override === true,
  } });
  return { vnJournal, vnPlaytimeHours };
}

export async function linkSteamNovel(db: Firestore, appId: string, uid: string, connection: SteamConnection, row: SteamGame,
  choice: NovelChoice, unlink = false) {
  if (!choice || !/^v[1-9]\d*$/.test(choice.id) || !Number.isSafeInteger(row.appId) || row.appId <= 0 ||
      !Number.isSafeInteger(row.minutes) || row.minutes < 0 || row.minutes > 6000000) throw new Error('Review the Steam release and choose a saved VN.');
  const vnId = choice.id;
  const connectionRef = steamConnectionRef(db, appId, uid);
  const novelRef = steamNovelRef(db, appId, uid, vnId);
  const gameRef = doc(db, root(appId, uid), `game:steam:${row.appId}`);
  await runTransaction(db, async transaction => {
    const [saved, novel, game] = await Promise.all([connectionRef, novelRef, gameRef].map(ref => transaction.get(ref)));
    const current = saved.data() as SteamConnection | undefined;
    if (!current || current.link !== connection.link || current.steamId !== connection.steamId || (current.lease?.expires || 0) > Date.now()) {
      throw new Error('Steam is syncing or the connection changed. Review your library again.');
    }
    const entry = novel.data();
    const log = game.data();
    const journal = readVnJournal(entry);
    const previous = journal.steamPlaytime;
    const links = { ...current.novelLinks };
    const apps = new Set(current.visualNovels || []);
    if ((apps.has(row.appId) && steamVisualNovelId(row.appId, current) !== vnId) ||
        (links[row.appId] && links[row.appId] !== vnId) || (log?.linkedVnId && log.linkedVnId !== vnId) ||
        (previous && previous.appId !== row.appId) || [...apps].some(id => id !== row.appId && steamVisualNovelId(id, current) === vnId)) {
      throw new Error('A different release or VN is already linked. Unlink it first.');
    }
    if (entry && (journal.revision !== choice.revision || vnTotals(journal).minutes !== choice.minutes)) {
      throw new Error('Your journal changed. Review the new hours and confirm again.');
    }
    const updatedAt = Math.max(Date.now(), (log?.updatedAt || 0) + 1);
    if (unlink) {
      if (previous) {
        delete journal.steamPlaytime;
        const { vnJournal, vnPlaytimeHours } = vnJournalFields(journal);
        transaction.update(novelRef, { vnJournal, vnPlaytimeHours });
      }
      if (log?.linkedVnId === vnId) {
        if (log.linkOnly) transaction.delete(gameRef);
        else transaction.update(gameRef, { linkedVnId: null, hiddenFromStats: true, shareOnProfile: false, updatedAt });
      }
      delete links[row.appId];
      apps.delete(row.appId);
    } else {
      if (!entry) throw new Error('Save this visual novel to your AniLog library before linking its Steam playtime.');
      if ((previous?.steamId === current.steamId && previous.minutes > row.minutes) ||
          (log?.steamPlaytime?.steamId === current.steamId && log.steamPlaytime.minutes > row.minutes)) {
        throw new Error('Newer Steam hours are available. Review your library again.');
      }
      if (links[row.appId] === vnId && previous?.steamId === current.steamId && previous.override && previous.include &&
          log?.linkedVnId === vnId && vnSteamIsCurrent(entry, journal, row)) return;
      transaction.update(novelRef, steamNovelFields(entry, current.steamId, row, true));
      // Reserve this Steam ID even if no game existed. Keep any private notes and ratings.
      transaction.set(gameRef, { ...(!log ? { mediaType: 'game', title: row.title, linkOnly: true } : {}),
        linkedVnId: vnId, shareOnProfile: false, hiddenFromStats: true, updatedAt }, { merge: true });
      if (log?.shareOnProfile) transaction.delete(doc(sharedGames(db, appId, uid), `game:steam:${row.appId}`));
      links[row.appId] = vnId;
      apps.add(row.appId);
    }
    transaction.update(connectionRef, { visualNovels: [...apps], novelLinks: links, libraryFingerprint: null,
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
    const games = steamImportGames(rows, activeLease);
    const novels = selected ? [] : rows.filter(row => activeLease.visualNovels?.includes(row.appId) && steamVisualNovelId(row.appId, activeLease));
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
      if (existing?.linkedVnId) return false;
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
          if (currentLog?.linkedVnId) return;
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
    for (let start = 0; start < novels.length; start += 120) {
      const batch = novels.slice(start, start + 120);
      const refs = batch.map(row => steamNovelRef(db, appId, uid, steamVisualNovelId(row.appId, activeLease)));
      await runTransaction(db, async transaction => {
        const [linked, ...originals] = await Promise.all([connectionRef, ...refs].map(ref => transaction.get(ref)));
        if (linked.data()?.lease?.id !== lease.id) throw new Error('The Steam connection changed. Review the import again.');
        originals.forEach((snapshot, index) => {
          const entry = snapshot.data();
          const row = batch[index];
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
