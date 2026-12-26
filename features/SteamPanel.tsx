import { steamVnIds } from '../services/steam-vns';
import { reviewOldImports, untouchedImport, standardSteamLog, applySteamCleanup, type CleanupAction, type OldImport } from '../services/steam-sync';
import { animeGame, steamGameReason } from '../server/steam-media.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Gamepad2, RefreshCw } from 'lucide-react';
import { deleteDoc, getDocFromServer, updateDoc, type Firestore } from 'firebase/firestore';
import { Link, useSearchParams } from 'react-router-dom';
import { gameTime } from '../services/profile';
import { fetchVnDetails } from '../services/vndb';
import { loadGameLog, type GameLog } from '../services/game-library';
import { nextSteamSync, restoreSteamConnection, steamPreferencesRef, keepSteamGame, linkSteamNovel, steamConnectionRef, savedNovelChoices, suggestNovels, steamRequest, steamVisualNovelId, syncSteamGames, type SteamConnection, type SteamGame } from '../services/steam-sync';
import { titleLinkPath } from '../services/title-links';
import type { useSteamConnection } from './useSteamConnection';

type Props = { onPending?:(count:number)=>void; libraryReady: boolean; libraryError: string; entries: Record<string, any>[]; db: Firestore; appId: string; uid: string; status: ReturnType<typeof useSteamConnection> };
const actionClass = 'anilog-control w-fit';

export function SteamPanel({ onPending, libraryReady, libraryError, entries, db, appId, uid, status }: Props) {
  const [params, setParams] = useSearchParams();
  const callback = params.get('steam');
  const handled = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [library, setLibrary] = useState<{ games: SteamGame[]; skipped: number; catalogue: Record<string, string>; link: string; expires: number } | null>(null);
  const [unplayed, setUnplayed] = useState(false);
  const [novelQuery, setNovelQuery] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('playtime');
  const [limit, setLimit] = useState(30);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const linked = status?.linked;
  const leaseActive = (linked?.lease?.expires || 0) > Date.now();
  const [cleanup,setCleanup]=useState<{link:string; rows:OldImport[]; releases:Record<string,string>} | null>(null);
  const [picked,setPicked]=useState(new Set<string>());
  const [decision,setDecision]=useState<CleanupAction | null>(null);
  const [includeReviewed,setIncludeReviewed]=useState(false);
  const older=cleanup && linked?.link===cleanup.link ? cleanup : null;
  const visibleOlder = older?.rows.filter(row=>includeReviewed || (!row.steamCleanupKept && !row.hiddenFromStats)) || [];
  const selectedOlder = visibleOlder.filter(row=>picked.has(row.id));
  const customized = selectedOlder.filter(row=>!standardSteamLog(row)).length;
  const selectedMinutes = selectedOlder.reduce((sum,row)=>sum+row.playtimeMinutes,0);
  async function reviewOlder() {
    const releases=await steamVnIds();
    const rows=await reviewOldImports(db,appId,uid,linked,releases);
    setLibrary(null);
    setDecision(null);
    setIncludeReviewed(false);
    setPicked(new Set());
    setCleanup({link:linked.link,rows,releases});
  }
  async function commitCleanup() {
    if (!decision || !older || !selectedOlder.length) return;
    const verb = {keep:'Kept',hide:'Hid',remove:'Removed'}[decision];
    try {
      const count=await applySteamCleanup(db,appId,uid,linked,selectedOlder,older.releases,decision);
      setNotice(`${verb} ${count} of ${selectedOlder.length} selected. Changed or already handled entries were skipped.`);
    } catch {
      throw new Error('Cleanup stopped. Some changes may have been saved. Review older imports again.');
    } finally {
      setCleanup(null);
      setDecision(null);
      setPicked(new Set());
    }
  }
  const review = library && library.link === linked?.link ? library : null;
  const reviewForm = useRef<HTMLDivElement>(null);
  const [pair, setPair] = useState<{ app: number; vn: string } | null>(null);
  const [conversion, setConversion] = useState<{ app: number; id: string; title: string; imageUrl: string; log: GameLog | null } | null>(null);
  const [asGames, setAsGames] = useState<Set<number>>(new Set());
  const choices = useMemo(() => savedNovelChoices(entries), [entries]);
  const candidates = useMemo(() => suggestNovels(review?.games || [], choices, linked, review?.catalogue), [review, choices, linked]);
  const suggestions = useMemo(() => {
    const matches = new Map(candidates);
    for (const id of asGames) if (!review?.games.some(row=>row.appId===id && row.suggestedVnId) && !steamVisualNovelId(id, linked) && !choices.some(vn => vn.steamApp === id)) matches.delete(id);
    return matches;
  }, [candidates, choices, linked, asGames, review]);
  useEffect(()=>{
    if(!onPending) return;
    const linkedIds=new Set(choices.filter(c=>c.steamId===linked?.steamId && c.override && linked?.novelLinks?.[c.steamApp]===c.id).map(c=>c.steamApp));
    onPending(libraryReady && review ? review.games.filter(row=>suggestions.has(row.appId) && !linkedIds.has(row.appId)).length : 0);
  },[onPending,libraryReady,linked,review,suggestions,choices]);
  const release = review?.games.find(row => row.appId === pair?.app);
  const selectedNovel = choices.find(item => item.id === pair?.vn);
  const creating = conversion && conversion.app === release?.appId && conversion.id === pair?.vn && !selectedNovel ? conversion : null;
  const foreign = selectedNovel?.steamId && selectedNovel.steamId !== linked?.steamId;
  const conflict = foreign || (selectedNovel?.steamApp && selectedNovel.steamApp !== release?.appId);
  const canUnlink = !conflict && release && (selectedNovel?.steamApp === release.appId || linked.visualNovels?.includes(release.appId));
  const kept = review?.games.filter(row => asGames.has(row.appId) && !suggestions.has(row.appId)) || [];
  const otherEditions = release && pair.vn && review.catalogue[release.appId] === pair.vn ?
    review.games.filter(row => row.appId !== release.appId && review.catalogue[row.appId] === pair.vn &&
      suggestions.get(row.appId) === pair.vn) : [];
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
      const count = await restoreSteamConnection(db, appId, uid, proof, true);
      setNotice(count ? `Steam reconnected. Restored ${count} visual novel links.` : 'Steam connected. Review your games to import them.');
    });
  // Handle the return from Steam once for this mounted Settings page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callback, appId, db, uid]);

  async function preview() {
    setCleanup(null);
    const [response, preferences] = await Promise.all([
      steamRequest<{ games: SteamGame[]; skipped?: number }>(db, uid, 'library', { link: linked.link, review:true }),
      getDocFromServer(steamPreferencesRef(db, appId, uid, linked.steamId)),
    ]);
    setPair(null);
    const games=response.games.filter(row=>row.novelId || row.suggestedVnId || steamVisualNovelId(row.appId,linked) || animeGame(row));
    const catalogue=Object.fromEntries(games.filter(row=>row.novelId).map(row=>[row.appId,row.novelId]));
    setAsGames(new Set<number>((preferences.data()?.games || []).filter(id=>!catalogue[id])));
    setConversion(null);
    setLibrary({ catalogue, skipped: response.skipped || 0, games: games.sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title)),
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

  async function classify(id: number, keep: boolean) {
    requireReview();
    await keepSteamGame(db, appId, uid, linked.steamId, id, keep);
    setAsGames(current => {
      const next = new Set(current);
      if (keep) next.add(id);
      else next.delete(id);
      return next;
    });
    setPair(null);
    setNotice(keep ? 'Saved as a game for this Steam account.' : 'Restored to visual novel review.');
  }

  async function reviewNew(app: number, id: string) {
    requireReview();
    const [vn, log] = await Promise.all([fetchVnDetails(id), loadGameLog(db, appId, uid, `game:steam:${app}`)]);
    if (log?.steamPlaytime?.steamId && log.steamPlaytime.steamId !== linked.steamId) throw new Error('Reconnect the original Steam account to convert this game.');
    setConversion({ app, id, title: vn.title, imageUrl: vn.imageUrl || '', log });
    selectPair(app, id);
  }

  useEffect(() => {
    if (pair) reviewForm.current?.scrollIntoView({ block: 'nearest' });
  }, [pair]);

  function selectPair(app: number, vn: string) {
    setError('');
    setNotice('');
    setPair({ app, vn });
  }

  async function confirmNovel(unlink: boolean) {
    requireReview();
    if (!release || !pair?.vn || (!selectedNovel && !unlink && !creating)) return;
    await linkSteamNovel(db, appId, uid, linked, release, selectedNovel ||
      { id: pair.vn, title: release.title, revision: 0, minutes: 0 }, unlink, creating ? { id: creating.id, title: creating.title,
        imageUrl: creating.imageUrl, gameRevision: creating.log?.updatedAt || 0 } : undefined, otherEditions.map(row => row.appId));
    if (!unlink) setAsGames(current => { const next = new Set(current); next.delete(release.appId); return next; });
    setPair(null);
    setNotice(unlink ? 'Steam link removed.' : `${release.title} now counts once using Steam time.`);
  }

  return <section className="account-panel" aria-labelledby="steam-settings">
    <h3 id="steam-settings" className="flex items-center gap-2"><Gamepad2 size={18} aria-hidden="true" /> Steam</h3>
    <p className="text-sm text-gray-300">Review recognized anime franchises and visual novels. Other games are skipped, including during auto-sync. Games follow library visibility unless hidden. Imports and syncs never post activity.</p>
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
          {linked.lastSyncAt && <span>Last successful sync {new Date(linked.lastSyncAt).toLocaleString()}</span>}
          {linked.autoSync && linked.imported && <span>Auto-sync every 6 hours while AniLog is open and online. {nextSteamSync(linked) > Date.now() ? 'Next check ' + new Date(nextSteamSync(linked)).toLocaleString() : 'Check due now.'}</span>}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-200">
          <input type="checkbox" checked={linked.autoSync} disabled={busy}
            onChange={event => { const autoSync = event.target.checked; void run(() => updateDoc(steamConnectionRef(db, appId, uid), { autoSync })); }} />
          Refresh matched games and linked visual novels while using AniLog
        </label>
        {linked.retryAfter > Date.now() && <p className="text-xs text-amber-200">The last sync couldn’t finish. Try Sync now to retry.</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionClass} disabled={busy || leaseActive} onClick={() => void run(preview)}>Review Steam library</button>
          <button type="button" className={actionClass} disabled={busy || leaseActive} onClick={()=>void run(reviewOlder)}>Review older imports</button>
          {linked.imported && <button type="button" className={actionClass} disabled={busy || leaseActive} onClick={() => void run(async () => {
            const updated = await syncSteamGames(db, appId, uid, linked, 'manual');
            setNotice(linked.visualNovels?.length ? 'Steam sync finished for your games and linked visual novels.'
              : updated ? `Refreshed playtime for ${updated} ${updated === 1 ? 'game' : 'games'}.` : 'Steam playtime is up to date.');
          })}><RefreshCw size={15} aria-hidden="true" /> Sync now</button>}
          <button type="button" className={actionClass} disabled={busy} onClick={() => setConfirmDisconnect(value => !value)}>Disconnect</button>
        </div>
        {older && <section className="anilog-surface space-y-3 rounded-xl p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold">Older Steam imports · {visibleOlder.length}</h4>
            <button type="button" className={actionClass} disabled={busy} onClick={()=>setCleanup(null)}>Close</button>
          </div>
          <p className="text-xs leading-relaxed text-gray-300">These games have no current anime or VN match. Keep leaves a log as it is. Hide keeps the log private and excludes it from Stats, profiles and Compare. Past posts stay visible.</p>
          {older.rows.some(row=>row.steamCleanupKept || row.hiddenFromStats) &&
            <label className="flex items-center gap-2"><input type="checkbox" disabled={busy || !!decision} checked={includeReviewed}
              onChange={e=>{setIncludeReviewed(e.target.checked);setPicked(new Set());}}/>Include kept and hidden games</label>}
          {visibleOlder.length ? <>
            <fieldset disabled={busy || !!decision} className="min-w-0 space-y-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" className={actionClass} disabled={!visibleOlder.some(untouchedImport)}
                  onClick={()=>setPicked(new Set(visibleOlder.filter(untouchedImport).map(row=>row.id)))}>Select untouched</button>
                <button type="button" className={actionClass} disabled={!picked.size} onClick={()=>setPicked(new Set())}>Clear selection</button>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-white/10">
                {visibleOlder.map(row=><label key={row.id} className="flex min-h-11 cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" checked={picked.has(row.id)} onChange={event=>{
                    const next=new Set(picked);
                    if(event.target.checked) next.add(row.id); else next.delete(row.id);
                    setPicked(next);
                  }}/>
                  <span className="min-w-0 flex-1 break-words">{row.title}
                    <small className="block text-gray-400">{[
                      row.hiddenFromStats ? 'Hidden' : row.shareOnProfile ? row.profileShareSource==='automatic' ? 'Shared automatically' : 'Shared' : 'Unshared',
                      row.steamCleanupKept && 'Kept', !standardSteamLog(row) && 'Edited',
                      row.steamPlaytime.mode==='manual' ? 'Manual total' : row.steamPlaytime.mode==='additional' ? 'Steam + extra' : 'Steam',
                    ].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span className="text-xs tabular-nums text-gray-300">{gameTime(row.playtimeMinutes)}</span>
                </label>)}
              </div>
            </fieldset>
            {picked.size>0 && <p className="text-xs text-gray-300">{picked.size} selected · {gameTime(selectedMinutes)} logged{customized>0 && ' · '+customized+' edited'}</p>}
            {!decision ? <div className="flex flex-wrap gap-2">
              {(['keep','hide','remove'] as const).map(action=><button key={action} type="button"
                disabled={busy || leaseActive || !picked.size} className={actionClass+(action==='remove'?' text-rose-300':'')}
                onClick={()=>setDecision(action)}>{{keep:'Keep',hide:'Hide',remove:'Remove'}[action]} selected</button>)}
            </div> : <div className="space-y-2">
              <p role="alert" className={decision==='remove'?'text-rose-300':'text-gray-200'}>
                {decision==='remove' ? 'Permanently delete the selected AniLog entries, hours, ratings, notes and journal moments? This cannot be undone.' :
                  decision==='hide' ? 'Hide the selection? Restore it anytime in Stats → Franchises.' : 'Keep the selection with its current visibility and skip it in future reviews?'}
                {' '}Changes apply to your account on both preview and main. Steam is unchanged.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={actionClass} disabled={busy || leaseActive}
                  onClick={()=>void run(commitCleanup)}>{decision==='remove'?'Confirm removal':decision==='hide'?'Confirm hide':'Confirm keep'}</button>
                <button type="button" className={actionClass} disabled={busy} onClick={()=>setDecision(null)}>Back</button>
              </div>
            </div>}
          </> : <p>No more unmatched games to review.</p>}
        </section>}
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
      <section id="steam-matches" className="space-y-3 border-t border-white/10 pt-3" aria-label="Visual novel playtime">
        <h4 className="font-semibold">Visual novel playtime</h4>
        <p className="text-xs text-gray-300">Choose one release per VN. Review a match to convert a previous game import or add a new VN. Suggestions stay out of game imports.</p>
        <p className="text-xs text-gray-400">Release matches from <a className="underline" href="https://vndb.org/">VNDB</a> under <a className="underline" href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a> · <a className="underline" href="/steam-vn-ids.json" download>Steam IDs</a> · <a className="underline" href="/steam-vn-aliases.json" download>Search index</a></p>
        <input type="search" aria-label="Search Steam visual novels" placeholder="Search Steam visual novels…" className="anilog-control w-full" value={novelQuery} onChange={event => setNovelQuery(event.target.value)} />
        <ul className="max-h-64 divide-y divide-white/10 overflow-y-auto">
          {review.games.filter(row => suggestions.has(row.appId) && row.title.toLowerCase().includes(novelQuery.trim().toLowerCase())).map(row => {
            const id = suggestions.get(row.appId);
            const choice = choices.find(item => item.id === id);
            const active = choice?.steamApp === row.appId && choice.steamId === linked.steamId && choice.override && linked.novelLinks?.[row.appId] === id;
            return <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={row.appId}>
              <div className="min-w-0">
                <Link to={titleLinkPath(id)} className="break-words text-sm font-medium hover:underline">{row.title}</Link>
                <p className="text-xs text-gray-400">{gameTime(row.minutes)} on Steam{choice ? ` · ${gameTime(choice.minutes)} in journal` : ' · Visual novel'} · {active ? 'Using Steam time' : linked.novelLinks?.[row.appId] ? 'Saved link' : row.novelId ? 'VNDB release' : 'Title match · verify before linking'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!choice && !linked.visualNovels?.includes(row.appId) ? <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => reviewNew(row.appId, id))}>Review as VN</button> :
                  <button type="button" className={actionClass} disabled={busy} onClick={() => selectPair(row.appId, id)}>{active ? 'Manage link' : 'Review match'}</button>}
                {!row.novelId && !row.suggestedVnId && !steamVisualNovelId(row.appId, linked) && !choice?.steamApp &&
                  <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => classify(row.appId, true))}>Keep as game</button>}
              </div>
            </li>;
          })}
        </ul>
        {!!kept.length && <details className="text-sm">
          <summary className="cursor-pointer py-2 text-gray-300">Kept as games ({kept.length})</summary>
          {kept.map(row => <div key={row.appId} className="flex flex-wrap items-center justify-between gap-2 py-1">
            <span>{row.title}</span><button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => classify(row.appId, false))}>Review again</button>
          </div>)}
        </details>}
        <button type="button" className={actionClass} disabled={busy} onClick={() => selectPair(0, '')}>Match another Steam title</button>
        {pair && <div ref={reviewForm} className="anilog-surface space-y-3 rounded-xl p-3 text-sm">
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
                {creating && <option value={creating.id}>{creating.title} · New VN</option>}
                {choices.map(item => <option key={item.id} value={item.id}>{item.title} · {gameTime(item.minutes)}</option>)}
              </select>
            </label>
          </div>
          {creating && <>
            <p>{creating.log ? 'Convert the game' : 'Add'} <strong>{creating.title}</strong> as a visual novel with <strong>{gameTime(release.minutes)}</strong> from Steam?</p>
            {creating.log && <p>Keep the current rating ({creating.log.score || 'unrated'}), status and private notes. The game will be archived with its original {gameTime(creating.log.playtimeMinutes)}.</p>}
            <p className="text-xs text-gray-300">{creating.log?.hiddenFromStats ? 'The VN will stay hidden from Stats and your public library.' : 'This VN and its Steam hours will follow your library visibility, even if the game was private.'} No activity will be posted.</p>
          </>}
          {conflict && <p role="status" className="text-amber-200">{foreign ? 'Reconnect the original Steam account to unlink this VN first.' : 'This VN already uses a different Steam release. Unlink that edition first to switch.'}</p>}
          {!choices.length && !creating && <p>Save a visual novel to your library first.</p>}
          {release && selectedNovel && !conflict && <>
            <p>Use <strong>{gameTime(release.minutes)}</strong> from {release.title} instead of <strong>{gameTime(selectedNovel.minutes)}</strong> logged manually for {selectedNovel.title}?</p>
            <p className="text-xs leading-relaxed text-gray-300">Stats and anyone who can see this VN will use Steam time, including future syncs. Your journal stays intact. Any separate game, including its rating and notes, stays in your private archive. Your VN rating and notes stay as they are.</p>
          </>}
          {!conflict && !!otherEditions.length && (creating || selectedNovel) && <div className="rounded-lg bg-white/5 p-3 text-xs text-gray-300">
            <p className="font-semibold text-white">Only {release.title} will supply hours.</p>
            <p className="my-1">Confirming also archives any game imports of these editions from this Steam account and removes them from Stats and your profile.</p>
            <ul>{otherEditions.map(row => <li key={row.appId}>{row.title} · {gameTime(row.minutes)}</li>)}</ul>
          </div>}
          {canUnlink && <p className="text-xs text-gray-300">Unlinking restores journal time. Any previous game log returns to My games with sharing and Stats off.</p>}
          <div className="flex flex-wrap gap-2">
            {(selectedNovel || creating) && release && !conflict && <button type="button" disabled={busy || leaseActive} className="anilog-control !h-auto min-h-10 !whitespace-normal !bg-white !text-black" onClick={() => void run(() => confirmNovel(false))}>{creating ? creating.log ? 'Convert to VN and use Steam hours' : 'Add VN with Steam hours' : 'Confirm Steam hours'}</button>}
            {canUnlink && <button type="button" disabled={busy || leaseActive} className={actionClass} onClick={() => void run(() => confirmNovel(true))}>Unlink and restore</button>}
            <button type="button" className={actionClass} disabled={busy} onClick={() => setPair(null)}>Cancel</button>
          </div>
          {error && <p role="alert" className="text-rose-200">{error}</p>}
        </div>}
      </section>
      <h4 className="border-t border-white/10 pt-3 font-semibold">Anime-related games</h4>
      <p className="text-xs text-gray-400">{review.skipped.toLocaleString()} titles skipped without a recognized anime or VN match. Only checked games will import. Existing manual totals stay in place.</p>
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
          <span className="min-w-0 flex-1 break-words">{game.title}<small className="block text-gray-400">{steamGameReason(game)}</small></span><span className="shrink-0 text-xs text-gray-300">{gameTime(game.minutes)}</span>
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
