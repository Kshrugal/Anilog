import { steamVnIds } from '../services/steam-vns';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Gamepad2, RefreshCw } from 'lucide-react';
import { deleteDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { Link, useSearchParams } from 'react-router-dom';
import { gameTime } from '../services/profile';
import { linkSteamNovel, steamConnectionRef, savedNovelChoices, suggestNovels, steamRequest, steamVisualNovelId, syncSteamGames, type SteamConnection, type SteamGame } from '../services/steam-sync';
import { titleLinkPath } from '../services/title-links';
import type { useSteamConnection } from './useSteamConnection';

type Props = { requestLibrary: () => void; libraryReady: boolean; libraryError: string; entries: Record<string, any>[]; db: Firestore; appId: string; uid: string; status: ReturnType<typeof useSteamConnection> };
const actionClass = 'anilog-control w-fit';

export function SteamPanel({ requestLibrary, libraryReady, libraryError, entries, db, appId, uid, status }: Props) {
  const [params, setParams] = useSearchParams();
  const callback = params.get('steam');
  const handled = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [library, setLibrary] = useState<{ games: SteamGame[]; catalogue: Record<string, string>; link: string; expires: number } | null>(null);
  const [unplayed, setUnplayed] = useState(false);
  const [novelQuery, setNovelQuery] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('playtime');
  const [limit, setLimit] = useState(30);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const linked = status?.linked;
  const leaseActive = (linked?.lease?.expires || 0) > Date.now();
  const review = library && library.link === linked?.link ? library : null;
  const [pair, setPair] = useState<{ app: number; vn: string } | null>(null);
  const [asGames, setAsGames] = useState<Set<number>>(new Set());
  const choices = useMemo(() => savedNovelChoices(entries), [entries]);
  const suggestions = useMemo(() => {
    const matches = suggestNovels(review?.games || [], choices, linked, review?.catalogue);
    for (const id of asGames) if (!steamVisualNovelId(id, linked)) matches.delete(id);
    return matches;
  }, [review, choices, linked, asGames]);
  const release = review?.games.find(row => row.appId === pair?.app);
  const selectedNovel = choices.find(item => item.id === pair?.vn);
  const canUnlink = release && (selectedNovel?.steamApp === release.appId || linked.visualNovels?.includes(release.appId));
  const eligible = review?.games.filter(game => !suggestions.has(game.appId) && (unplayed || game.minutes > 0)) || [];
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
    requestLibrary();
    const [{ games }, catalogue] = await Promise.all([
      steamRequest<{ games: SteamGame[] }>(db, uid, 'library', { link: linked.link }), steamVnIds(),
    ]);
    setPair(null);
    setAsGames(new Set());
    setLibrary({ catalogue, games: games.sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title)),
      link: linked.link, expires: Date.now() + 15 * 60_000 });
    setExcluded(new Set());
    setUnplayed(false);
    setLimit(30);
    setQuery('');
    setNovelQuery('');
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
    if (!suggestions.size) setLibrary(null);
    setNotice(count ? `${count.toLocaleString()} ${count === 1 ? 'game' : 'games'} added or updated.` : 'The selected games are up to date.');
  }

  function selectPair(app: number, vn: string) {
    setError('');
    setNotice('');
    setPair({ app, vn });
  }

  async function confirmNovel(unlink: boolean) {
    requireReview();
    if (!release || !pair?.vn || (!selectedNovel && !unlink)) return;
    await linkSteamNovel(db, appId, uid, linked, release, selectedNovel ||
      { id: pair.vn, title: release.title, revision: 0, minutes: 0 }, unlink);
    setPair(null);
    setNotice(unlink ? 'Steam link removed.' : `${release.title} now counts once using Steam time.`);
  }

  return <section className="account-panel" aria-labelledby="steam-settings">
    <h3 id="steam-settings" className="flex items-center gap-2"><Gamepad2 size={18} aria-hidden="true" /> Steam</h3>
    <p className="text-sm text-gray-300">Import games, link visual novels, and refresh playtime. Steam imports and syncs stay out of your activity feed.</p>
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
    {review && !libraryReady && <p role="status">{libraryError || 'Checking your saved visual novels…'}</p>}
    {review && libraryReady && <div className="anilog-surface space-y-3 rounded-xl p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Review Steam import</h4>
        <button type="button" onClick={() => setLibrary(null)} className={actionClass} disabled={busy}>Close review</button>
      </div>
      <section className="space-y-3 border-t border-white/10 pt-3" aria-label="Visual novel playtime">
        <h4 className="font-semibold">Visual novel playtime</h4>
        <p className="text-xs text-gray-300">Choose one Steam release per saved novel. Suggested matches stay out of bulk imports until you decide.</p>
        <p className="text-xs text-gray-400">Release matches from <a className="underline" href="https://vndb.org/">VNDB</a> under <a className="underline" href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a> · <a className="underline" href="/steam-vn-ids.json" download>Steam IDs</a> · <a className="underline" href="/steam-vn-aliases.json" download>Search index</a></p>
        <input type="search" aria-label="Search Steam visual novels" placeholder="Search Steam visual novels…" className="anilog-control w-full" value={novelQuery} onChange={event => setNovelQuery(event.target.value)} />
        <ul className="max-h-64 divide-y divide-white/10 overflow-y-auto">
          {review.games.filter(row => suggestions.has(row.appId) && row.title.toLowerCase().includes(novelQuery.trim().toLowerCase())).map(row => {
            const id = suggestions.get(row.appId);
            const choice = choices.find(item => item.id === id);
            const active = choice?.steamApp === row.appId && choice.override && linked.novelLinks?.[row.appId] === id;
            return <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={row.appId}>
              <div className="min-w-0">
                <Link to={titleLinkPath(id)} className="break-words text-sm font-medium hover:underline">{row.title}</Link>
                <p className="text-xs text-gray-400">{gameTime(row.minutes)} on Steam{choice ? ` · ${gameTime(choice.minutes)} in journal` : ' · Visual novel'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!choice ? <Link className={actionClass} to={titleLinkPath(id)}>Open VN to save</Link> :
                  <button type="button" className={actionClass} disabled={busy} onClick={() => selectPair(row.appId, id)}>{active ? 'Manage link' : 'Review match'}</button>}
                {!steamVisualNovelId(row.appId, linked) && !choice?.steamApp &&
                  <button type="button" className={actionClass} disabled={busy} onClick={() => setAsGames(current => new Set(current).add(row.appId))}>Keep as game</button>}
              </div>
            </li>;
          })}
        </ul>
        <button type="button" className={actionClass} disabled={busy} onClick={() => selectPair(0, '')}>Match another Steam title</button>
        {pair && <div className="anilog-surface space-y-3 rounded-xl p-3 text-sm">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1">Steam release
              <select className="anilog-control w-full min-w-0" value={pair.app} disabled={busy} onChange={e => {
                const id = Number(e.target.value);
                selectPair(id, suggestions.get(id) || '');
              }}>
                <option value={0}>Choose a Steam title</option>
                {[...review.games].sort((a,b) => a.title.localeCompare(b.title)).map(row =>
                  <option key={row.appId} value={row.appId}>{row.title} · {gameTime(row.minutes)}</option>)}
              </select>
            </label>
            <label className="grid min-w-0 gap-1">Your visual novel
              <select className="anilog-control w-full min-w-0" value={pair.vn} disabled={busy || !!linked.visualNovels?.includes(pair.app)} onChange={e => selectPair(pair.app, e.target.value)}>
                <option value="">Choose a saved VN</option>
                {choices.map(item => <option key={item.id} value={item.id}>{item.title} · {gameTime(item.minutes)}</option>)}
              </select>
            </label>
          </div>
          {!choices.length && <p>Save a visual novel to your library first.</p>}
          {release && selectedNovel && <>
            <p>Use <strong>{gameTime(release.minutes)}</strong> from {release.title} instead of <strong>{gameTime(selectedNovel.minutes)}</strong> logged manually for {selectedNovel.title}?</p>
            <p className="text-xs leading-relaxed text-gray-300">Stats and anyone who can see this VN will use Steam time, including future syncs. Your journal stays intact. Any separate Games entry will be archived privately and removed from your profile.</p>
          </>}
          {canUnlink && <p className="text-xs text-gray-300">Unlinking restores journal time. Any previous game log returns to My games with sharing and Stats off.</p>}
          <div className="flex flex-wrap gap-2">
            {selectedNovel && release && <button type="button" disabled={busy || leaseActive} className="anilog-control !bg-white !text-black" onClick={() => void run(() => confirmNovel(false))}>Confirm Steam hours</button>}
            {canUnlink && <button type="button" disabled={busy || leaseActive} className={actionClass} onClick={() => void run(() => confirmNovel(true))}>Unlink and restore</button>}
            <button type="button" className={actionClass} disabled={busy} onClick={() => setPair(null)}>Cancel</button>
          </div>
          {error && <p role="alert" className="text-rose-200">{error}</p>}
        </div>}
      </section>
      <h4 className="border-t border-white/10 pt-3 font-semibold">Games</h4>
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
      <button type="button" className={actionClass} disabled={busy || leaseActive || !!pair || !chosen.length} onClick={() => void run(commitImport)}>
        Import {chosen.length.toLocaleString()} {chosen.length === 1 ? 'game' : 'games'}
      </button>
    </div>}
    {error && (!pair || !review) && <p role="alert" className="text-sm text-rose-200">{error}</p>}
    {notice && <p role="status" className="text-sm text-gray-200">{notice}</p>}
  </section>;
}
