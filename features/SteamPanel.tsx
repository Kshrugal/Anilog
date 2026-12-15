import { useEffect, useRef, useState } from 'react';
import { Gamepad2, RefreshCw } from 'lucide-react';
import { deleteDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { Link, useSearchParams } from 'react-router-dom';
import { gameTime } from '../services/profile';
import { linkSteamNovel, steamConnectionRef, steamImportGames, steamRequest, steamVisualNovelId, syncSteamGames, type SteamConnection, type SteamGame } from '../services/steam-sync';
import { titleLinkPath } from '../services/title-links';
import type { useSteamConnection } from './useSteamConnection';

type Props = { db: Firestore; appId: string; uid: string; status: ReturnType<typeof useSteamConnection> };
const actionClass = 'anilog-control w-fit';

export function SteamPanel({ db, appId, uid, status }: Props) {
  const [params, setParams] = useSearchParams();
  const callback = params.get('steam');
  const handled = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [library, setLibrary] = useState<{ games: SteamGame[]; novels: SteamGame[]; link: string; expires: number } | null>(null);
  const [unplayed, setUnplayed] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('playtime');
  const [limit, setLimit] = useState(30);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const linked = status?.linked;
  const leaseActive = (linked?.lease?.expires || 0) > Date.now();
  const review = library && library.link === linked?.link ? library : null;
  const eligible = review?.games.filter(game => unplayed || game.minutes > 0) || [];
  const chosen = eligible.filter(game => !excluded.has(game.appId));
  const matching = eligible.filter(game => !query.trim() || game.title.toLowerCase().includes(query.trim().toLowerCase()));
  if (sort === 'title') matching.sort((a, b) => a.title.localeCompare(b.title));
  const allMatchesChosen = matching.every(game => !excluded.has(game.appId));
  const anyMatchChosen = matching.some(game => !excluded.has(game.appId));

  function selectMatches(include: boolean) {
    setExcluded(current => {
      const next = new Set(current);
      for (const game of matching) {
        if (include) next.delete(game.appId);
        else next.add(game.appId);
      }
      return next;
    });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Steam couldn’t finish. Try again.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!callback || handled.current || busy) return;
    handled.current = true;
    const next = new URLSearchParams(params);
    next.delete('steam');
    setParams(next, { replace: true });
    if (callback !== 'linked') {
      setError(callback === 'cancelled' ? 'Steam sign-in was cancelled.' : 'Steam sign-in could not be verified. Connect again to retry.');
      return;
    }
    void run(async () => {
      const proof = await steamRequest<Pick<SteamConnection, 'steamId' | 'link'>>(db, uid, 'finish');
      await setDoc(steamConnectionRef(db, appId, uid), { ...proof, autoSync: true, imported: false });
      setNotice('Steam connected. Review your games to import them.');
    });
  // Handle the return from Steam once for this mounted Settings page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callback, appId, db, uid]);

  async function preview() {
    const { games } = await steamRequest<{ games: SteamGame[] }>(db, uid, 'library', { link: linked.link });
    const available = steamImportGames(games);
    setLibrary({ games: available.sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title)),
      novels: games.filter(game => steamVisualNovelId(game.appId)), link: linked.link, expires: Date.now() + 15 * 60_000 });
    setExcluded(new Set());
    setUnplayed(false);
    setLimit(30);
    setQuery('');
  }

  function requireReview() {
    if (!review || review.expires < Date.now()) {
      setLibrary(null);
      throw new Error('The Steam preview expired. Review your library again.');
    }
  }

  async function commitImport() {
    requireReview();
    const count = await syncSteamGames(db, appId, uid, linked, 'manual', chosen);
    if (!review.novels.length) setLibrary(null);
    setNotice(count ? `${count.toLocaleString()} ${count === 1 ? 'game' : 'games'} added or updated.` : 'The selected games are up to date.');
  }

  async function linkNovel(row: SteamGame) {
    requireReview();
    await linkSteamNovel(db, appId, uid, linked, row);
    setNotice(`${row.title} is linked to your visual novel log.`);
  }

  return <section className="account-panel" aria-labelledby="steam-settings">
    <h3 id="steam-settings" className="flex items-center gap-2"><Gamepad2 size={18} aria-hidden="true" /> Steam</h3>
    <p className="text-sm text-gray-300">Import games, link supported visual novels, and refresh playtime. Steam imports and syncs stay out of your activity feed.</p>
    {!status ? <p role="status" className="text-sm text-gray-400">Checking Steam availability…</p> : !status.available
      ? <p role="status" className="text-sm text-gray-400">Steam linking is awaiting server setup.</p>
      : status.error ? <p role="alert" className="text-sm text-rose-200">{status.error}</p>
      : !linked ? <>
        <button type="button" className={actionClass} disabled={busy} onClick={() => void run(async () => {
          const { url } = await steamRequest<{ url: string }>(db, uid, 'connect');
          window.location.assign(url);
        })}>{busy ? 'Connecting…' : 'Connect Steam'}</button>
        <p className="text-xs text-gray-400">Steam Game details must be public for AniLog to read your library and hours.</p>
      </> : <>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-300">
          <span className="font-semibold text-white">Connected</span>
          <a href={`https://steamcommunity.com/profiles/${linked.steamId}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">View Steam profile</a>
          {linked.lastSyncAt && <span>Last synced {new Date(linked.lastSyncAt).toLocaleString()}</span>}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-200">
          <input type="checkbox" checked={linked.autoSync} disabled={busy}
            onChange={event => { const autoSync = event.target.checked; void run(() => updateDoc(steamConnectionRef(db, appId, uid), { autoSync })); }} />
          Refresh imported games while using AniLog
        </label>
        {linked.retryAfter > Date.now() && <p className="text-xs text-amber-200">The last sync couldn’t finish. Try Sync now to retry.</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionClass} disabled={busy || leaseActive} onClick={() => void run(preview)}>Review Steam library</button>
          {linked.imported && <button type="button" className={actionClass} disabled={busy || leaseActive} onClick={() => void run(async () => {
            const updated = await syncSteamGames(db, appId, uid, linked, 'manual');
            setNotice(linked.visualNovels?.length ? 'Steam sync finished for your games and linked visual novels.'
              : updated ? `Refreshed playtime for ${updated} ${updated === 1 ? 'game' : 'games'}.` : 'Steam playtime is up to date.');
          })}><RefreshCw size={15} aria-hidden="true" /> Sync now</button>}
          <button type="button" className={actionClass} disabled={busy} onClick={() => setConfirmDisconnect(value => !value)}>Disconnect</button>
        </div>
        {leaseActive && <p role="status" className="text-xs text-gray-300">Syncing Steam games…</p>}
        {confirmDisconnect && <div className="anilog-surface space-y-2 rounded-xl p-3 text-sm">
          <p>Disconnect Steam and keep your saved games and hours?</p>
          <button type="button" className={actionClass} disabled={busy} onClick={() => void run(async () => {
            await deleteDoc(steamConnectionRef(db, appId, uid));
            setLibrary(null);
            setConfirmDisconnect(false);
            setNotice('Steam disconnected.');
          })}>Disconnect Steam</button>
        </div>}
      </>}
    {review && <div className="anilog-surface space-y-3 rounded-xl p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Review Steam import</h4>
        <button type="button" onClick={() => setLibrary(null)} className={actionClass} disabled={busy}>Close review</button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={unplayed} onChange={event => { setUnplayed(event.target.checked); setLimit(30); }} disabled={busy} /> Include unplayed games
      </label>
      <div className="flex flex-wrap gap-2"><input type="search" aria-label="Search Steam import" placeholder="Search Steam games" value={query} onChange={event => { setQuery(event.target.value); setLimit(30); }} className="anilog-control min-w-40 flex-1" />
        <select aria-label="Sort Steam import" value={sort} onChange={event => { setSort(event.target.value); setLimit(30); }} className={actionClass}>
          <option value="playtime">Most played</option><option value="title">Title A–Z</option>
        </select>
      </div>
      {!!matching.length && <div className="flex flex-wrap gap-2">
        <button type="button" className={actionClass} disabled={busy || allMatchesChosen} onClick={() => selectMatches(true)}>Select matches</button>
        <button type="button" className={actionClass} disabled={busy || !anyMatchChosen} onClick={() => selectMatches(false)}>Clear matches</button>
      </div>}
      <div className="max-h-72 divide-y divide-white/10 overflow-y-auto">
        {matching.slice(0, limit).map(game => <label key={game.appId} className="flex min-h-11 items-center gap-2 py-1 text-sm">
          <input type="checkbox" checked={!excluded.has(game.appId)} disabled={busy} onChange={event => {
            const include = event.target.checked;
            setExcluded(current => { const next = new Set(current); if (include) next.delete(game.appId); else next.add(game.appId); return next; });
          }} />
          <span className="min-w-0 flex-1 break-words">{game.title}</span><span className="shrink-0 text-xs text-gray-300">{gameTime(game.minutes)}</span>
        </label>)}
        {!matching.length && <p className="py-3 text-sm text-gray-400">No Steam games match this view.</p>}
      </div>
      {matching.length > limit && <button type="button" className={actionClass} onClick={() => setLimit(value => value + 30)}>Show more</button>}
      <button type="button" className={actionClass} disabled={busy || leaseActive || !chosen.length} onClick={() => void run(commitImport)}>
        Import {chosen.length.toLocaleString()} {chosen.length === 1 ? 'game' : 'games'}
      </button>
      {review.novels.length > 0 && <section className="space-y-2 border-t border-white/10 pt-3" aria-label="Matched visual novels">
        <h4 className="font-semibold">Matched visual novels</h4>
        <p className="text-xs text-gray-300">Link a Steam release to its existing visual novel log. AniLog counts the higher of Steam time and journal time so overlapping hours count once.</p>
        <ul className="divide-y divide-white/10">
          {review.novels.map(row => <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2" key={row.appId}>
            <div className="min-w-0">
              <Link to={titleLinkPath(steamVisualNovelId(row.appId))} className="break-words text-sm font-medium underline-offset-2 hover:underline">{row.title}</Link>
              <p className="text-xs text-gray-400">{gameTime(row.minutes)} on Steam</p>
            </div>
            <button type="button" className={actionClass} disabled={busy || leaseActive} onClick={() => void run(() => linkNovel(row))}>
              {linked.visualNovels?.includes(row.appId) ? 'Refresh VN playtime' : 'Link to VN log'}
            </button>
          </li>)}
        </ul>
      </section>}
    </div>}
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
    {notice && <p role="status" className="text-sm text-gray-200">{notice}</p>}
  </section>;
}
