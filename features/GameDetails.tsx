import { TileArtwork } from './TileArtwork';
import { gameTitle } from '../services/game-catalogue';
import { wideGameArt, saveGameArt } from '../services/game-artwork';
import { MomentEditor } from './Moments';
import { readMoments, type Moment } from '../services/moments';
import { useContext, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ExternalLink, X } from 'lucide-react';
import type { Firestore } from 'firebase/firestore';
import { ThemeContext } from '../App';
import { readOptions } from '../services/account-options';
import { gameActivity, gameLog, gameStatuses, loadGameLog, saveGameLog, type GameLog } from '../services/game-library';
import { validCompletionDate } from '../services/analytics';
import { totalSteamPlaytime, type SteamPlaytimeMode } from '../services/steam-playtime';
import { gameTime } from '../services/profile';
import type { GameTitle } from '../services/game-catalogue';
import { SteamAchievements } from './SteamAchievements';
import { MediumIcon, ScoreControl, LogSkeleton } from './TitleControls';
import { MediaPoster } from './MediaPoster';
import { useDialogFocus } from './useDialogFocus';

const localDate = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const hoursText = (minutes: number) => String(Number((minutes / 60).toFixed(2)));

export function GameDetails({ game, db, appId, uid, username, shared, onClose, onSignIn, onSaved }: {
  game: GameTitle; db: Firestore; appId: string; uid?: string; username?: string; shared?: { username: string; status: string; playtimeMinutes: number; score: number }; onClose: () => void; onSignIn?: () => void; onSaved: (removed: boolean) => void;
}) {
  const { theme, reduceEffects } = useContext(ThemeContext);
  const reduceMotion = useReducedMotion() || reduceEffects;
  const [wide, setWide] = useState(()=>Boolean(uid && wideGameArt(uid,game.id)));
  const cover = gameTitle(game.id,game.title).imageUrl || game.imageUrl;
  const poster = wide && game.bannerUrl || cover;
  const custom = game.id.startsWith('game:custom:');
  const [form, setForm] = useState({ title: game.title, status: 'planned', hours: '', score: 0, platform: '', notes: '', completedAt: '' });
  const [shareOnProfile, setShareOnProfile] = useState(false);
  const [franchiseName, setFranchiseName] = useState('');
  const [hidden, setHidden] = useState(false);
  const [defaultReady, setDefaultReady] = useState(false);
  const [postActivity, setPostActivity] = useState(false);
  const [steamMode, setSteamMode] = useState<SteamPlaytimeMode>('steam');
  const [saved, setSaved] = useState<GameLog | null>(null);
  const [loading, setLoading] = useState(Boolean(uid && game.title));
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const [moments,setMoments] = useState<Moment[]>([]);
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  const requestClose = () => {
    if (busy) return;
    if (removing) setRemoving(false);
    else if (dirty) setDiscard(value => !value);
    else onClose();
  };
  const dialog = useDialogFocus(requestClose, busy);
  const update = <K extends keyof typeof form>(field: K, value: typeof form[K]) => {
    setDirty(true);
    setForm(current => ({ ...current, [field]: value }));
    setError('');
    setRemoving(false);
  };

  useEffect(() => {
    if (!uid) return;
    let active = true;
    setDirty(false);
    setDiscard(false);
    setPostActivity(false);
    let pending = true;
    const timer = window.setTimeout(() => { pending = false; setDefaultReady(true); }, 3000);
    setDefaultReady(false);
    void readOptions(db, appId, uid).then(options => {
      if (active && pending) setPostActivity(options.postGames);
    }).catch(() => {}).finally(() => {
      window.clearTimeout(timer);
      if (active) setDefaultReady(true);
    });
    const cleanup = () => { active = false; window.clearTimeout(timer); };
    if (!game.title) return cleanup;
    loadGameLog(db, appId, uid, game.id).then(log => {
      if (!active) return;
      setSaved(log);
      setMoments(readMoments(log?.moments));
      setSteamMode(log?.steamPlaytime?.mode || 'steam');
      setFranchiseName(log?.franchiseName || '');
      setHidden(Boolean(log?.hiddenFromStats));
      setShareOnProfile(Boolean(log?.shareOnProfile));
      setForm(log ? { title: log.title, status: log.status, hours: hoursText(log.steamPlaytime?.mode === 'additional' ? log.steamPlaytime.manualMinutes : log.playtimeMinutes),
        score: log.score, platform: log.platform, notes: log.notes, completedAt: validCompletionDate(log.completedAt) ? log.completedAt : '' }
        : { title: game.title, status: 'planned', hours: '', score: 0, platform: '', notes: '', completedAt: '' });
      setLoading(false);
    }).catch(() => {
      if (active) { setLoadError(true); setLoading(false); }
    });
    return cleanup;
  }, [appId, attempt, db, game.id, game.title, uid]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await persist(false);
  }

  async function persist(remove: boolean) {
    if (!uid || busy || loading || loadError || discard || saved?.linkedVnId || (removing && !remove)) return;
    if (globalThis.navigator?.onLine===false) { setError('Offline. Keep this editor open and try again when connected.'); return; }
    setBusy(true);
    setError('');
    try {
      if (!remove && moments.some(m=>!m.text.trim())) throw Error('Enter text for each journal entry or remove empty entries.');
      const data = remove ? null : gameLog(custom ? form.title : game.title, form.status, form.hours, form.score, form.platform, form.notes);
      if (data && form.completedAt && !validCompletionDate(form.completedAt)) throw new Error('Enter a valid completion date.');
      const source = data && saved?.steamPlaytime ? { ...saved.steamPlaytime, mode: steamMode, manualMinutes: data.playtimeMinutes } : null;
      if (source) data.playtimeMinutes = totalSteamPlaytime(source);
      await saveGameLog(db, appId, uid, game.id, saved, data ? {
        ...data, ...(moments.length ? {moments} : {}), franchiseName: franchiseName.trim(), hiddenFromStats: hidden, shareOnProfile: !hidden && shareOnProfile, ...(source ? { steamPlaytime: source } : {}), ...(form.completedAt ? { completedAt: form.completedAt } : {}),
      } : null, {
        imageUrl: game.imageUrl, username, postActivity: defaultReady && !hidden && postActivity,
      });
      if (game.bannerUrl) saveGameArt(uid,game.id,!remove && wide);
      onSaved(remove);
    } catch (failure) {
      setError(failure instanceof Error && failure.message.startsWith('This game changed') ? failure.message :
        failure instanceof Error && /^Enter |^Choose |^Shorten /.test(failure.message) ? failure.message : 'Could not save your game. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function reload() {
    setLoading(true);
    setLoadError(false);
    setError('');
    setRemoving(false);
    setAttempt(value => value + 1);
  }

  const steam = saved?.steamPlaytime;
  const manualMinutes = Math.round(Number(form.hours) * 60);
  const effectiveMinutes = steam ? totalSteamPlaytime({ ...steam, mode: steamMode, manualMinutes }) : manualMinutes;
  const hasActivity = Boolean(gameActivity(saved, {
    ...saved, status: form.status, playtimeMinutes: effectiveMinutes, score: form.score,
  } as GameLog));
  const title = game.title || 'Add a game';
  return createPortal(<div className="media-detail-overlay">
    <motion.div className="media-detail-scene" initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }}>
      <div className="anilog-scrim absolute inset-0" onClick={requestClose} />
      <motion.div ref={dialog} className="media-detail-dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        style={{ '--title-accent': theme?.scrollbarThumb } as CSSProperties}
        initial={reduceMotion ? false : { scale: 0.99, y: 8 }} animate={{ scale: 1, y: 0 }} transition={{ duration: 0.18 }}>
        <button type="button" disabled={busy} onClick={requestClose} className="anilog-toolbar-icon media-detail-close" aria-label="Close details"><X size={20} /></button>
        <div className="media-detail-sidebar hidden w-56 shrink-0 flex-col gap-4 p-5 md:flex">
          <MediaPoster kind="game" src={poster} alt={game.title} className="aspect-[2/3] w-full rounded-lg border border-white/10 object-cover" />
          {game.steamAppId && <a href={`https://store.steampowered.com/app/${game.steamAppId}/`} target="_blank" rel="noreferrer" className="anilog-control w-fit">
            <ExternalLink size={15} aria-hidden="true" /> Steam
          </a>}
        </div>
        <form className="media-detail-main" onSubmit={submit} onChangeCapture={() => setDirty(true)}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !busy && uid && !discard && !removing && !saved?.linkedVnId) {
              event.preventDefault();
              event.currentTarget.requestSubmit();
            }
          }}>
          <div className="media-detail-content min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain">
            <header className="media-detail-heading" data-media="game">
              {(game.bannerUrl || game.imageUrl) && <div className="media-detail-art" aria-hidden="true"><img src={game.bannerUrl || game.imageUrl} alt="" referrerPolicy="no-referrer" decoding="async" data-wide={Boolean(game.bannerUrl)} /></div>}
              <MediaPoster kind="game" src={poster} alt="" loading="eager" className="h-24 w-16 shrink-0 rounded-lg border border-white/10 object-cover md:hidden" />
              <div className="min-w-0 space-y-1">
                <p className="media-detail-kind"><MediumIcon kind="game" />Game{game.franchise && ` · ${game.franchise}`}</p>
                <h2 className="break-words text-2xl font-bold sm:text-3xl">{title}</h2>
                {game.platforms && <p className="text-xs text-gray-300">{game.platforms}</p>}
              </div>
            </header>
            {game.synopsis && <p className="max-w-prose text-sm leading-relaxed text-gray-300">{game.synopsis}</p>}
            {game.steamAppId && <a href={`https://store.steampowered.com/app/${game.steamAppId}/`} target="_blank" rel="noreferrer" className="anilog-control w-fit md:hidden">View on Steam <ExternalLink size={14} /></a>}
            {shared && <div className="anilog-surface flex flex-wrap items-baseline justify-between gap-2 rounded-xl px-4 py-3">
              <h3 className="text-sm font-semibold">{shared.username}’s game log</h3>
              <p className="text-xs text-gray-300">{gameStatuses[shared.status]} · {gameTime(shared.playtimeMinutes)} played{shared.score > 0 && ` · ${shared.score}/10`}</p>
            </div>}
            {loading ? <LogSkeleton label="Loading your game log…" /> : loadError
              ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-200">Could not load your game log. <button type="button" className="anilog-control" onClick={reload}>Retry</button></div>
              : saved?.linkedVnId ? <p className="anilog-surface rounded-xl p-4 text-sm">This release is tracked in your VN journal. Manage the link in Settings → Import &amp; export → Steam.</p>
              : uid && <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <legend className="mb-3 text-base font-semibold">Your game log</legend>
                {game.bannerUrl && <TileArtwork device poster={cover} wide={game.bannerUrl} value={poster}
                  choose={url=>{ setWide(url===game.bannerUrl); setDirty(true); }}/>}
                {custom && <label className="grid gap-1.5 text-sm sm:col-span-2">Game title
                  <input className="anilog-control w-full" required maxLength={160} value={form.title} onChange={event => update('title', event.target.value)} />
                </label>}
                <label className="grid gap-1.5 text-sm">Status
                  <select className="anilog-control w-full" value={form.status} onChange={event => {
                    const value = event.target.value;
                    update('status', value);
                    if (value === 'completed' && !form.completedAt) update('completedAt', localDate(new Date()));
                  }}>
                    {Object.entries(gameStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                {!steam && <label className="grid gap-1.5 text-sm">Playtime (hours)
                  <input type="number" min="0" max="100000" step="0.01" placeholder="0" className="anilog-control w-full" value={form.hours} onChange={event => update('hours', event.target.value)} />
                </label>}
                {steam && <div className="anilog-surface grid gap-2 rounded-xl p-3 text-sm sm:col-span-2">
                  <p className="text-gray-300">Steam {gameTime(steam.minutes)} · Total {gameTime(effectiveMinutes)}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5">Playtime source
                      <select className="anilog-control w-full" value={steamMode} onChange={event => {
                        const mode = event.target.value as SteamPlaytimeMode;
                        if (mode === 'manual') update('hours', hoursText(effectiveMinutes));
                        if (mode === 'additional') update('hours', hoursText(steam.manualMinutes && steam.mode === 'additional' ? steam.manualMinutes : 0));
                        setSteamMode(mode);
                      }}>
                        <option value="steam">Steam hours</option><option value="manual">Manual total</option><option value="additional">Steam + extra hours</option>
                      </select>
                    </label>
                    {steamMode !== 'steam' && <label className="grid gap-1.5">{steamMode === 'additional' ? 'Extra hours' : 'Manual total (hours)'}
                      <input type="number" min="0" max="100000" step="0.01" placeholder="0" className="anilog-control w-full" value={form.hours} onChange={event => update('hours', event.target.value)} />
                    </label>}
                  </div>
                </div>}
                <div className="sm:col-span-2"><ScoreControl score={form.score} onChange={score => update('score', score)} /></div>
                <label className="grid gap-1.5 text-sm">Platform
                  <input maxLength={60} placeholder="PC, Switch, PlayStation…" className="anilog-control w-full" value={form.platform} onChange={event => update('platform', event.target.value)} />
                </label>
                {(form.status === 'completed' || (form.status === 'replaying' && form.completedAt)) && <label className="grid gap-1.5 text-sm sm:col-span-2">Completion date
                  <input type="date" className="anilog-control w-full sm:w-fit" value={form.completedAt} onChange={event => update('completedAt', event.target.value)} />
                </label>}
                <label className="grid gap-1.5 text-sm sm:col-span-2">Franchise
                  <input maxLength={120} className="anilog-control w-full" placeholder={game.franchise || 'Automatic'} value={franchiseName} onChange={event => setFranchiseName(event.target.value)} />
                  <span className="text-xs text-gray-400">Enter an existing or new group for Stats. Shared games show this name on your profile. Clear to reset.</span>
                </label>
                <div className="sm:col-span-2"><MomentEditor items={moments} medium="game" onChange={value=>{setMoments(value);setDirty(true);}}/></div>
                <label className="grid gap-1.5 text-sm sm:col-span-2">Private notes
                  <textarea rows={3} maxLength={2000} className="anilog-control w-full resize-y" value={form.notes} onChange={event => update('notes', event.target.value)} />
                </label>
                <div className="grid gap-2 border-t border-white/10 pt-3 sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={hidden} onChange={event => setHidden(event.target.checked)} /> Hide from Stats and profile
                  </label>
                  {hidden ? <p className="text-xs text-gray-400">Kept in your personal library. Saving turns off profile sharing for this game.</p> : <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={shareOnProfile} onChange={event => setShareOnProfile(event.target.checked)} /> Show this game on my profile
                  </label>}
                  {!hidden && shareOnProfile && <p className="text-xs text-gray-400">This game follows your library visibility.</p>}
                  {!hidden && hasActivity && <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" disabled={!defaultReady} checked={postActivity} onChange={event => setPostActivity(event.target.checked)} /> Post this update to followers
                  </label>}
                </div>
              </fieldset>}
            {uid && steam && game.steamAppId && <SteamAchievements key={steam.steamId} db={db} appId={appId} uid={uid} gameId={game.steamAppId} steamId={steam.steamId} />}
            {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-200">{error}
              {error.startsWith('This game changed') && <button type="button" className="anilog-control" onClick={reload}>Reload log</button>}
            </div>}
          </div>
          <div className="media-detail-actions flex flex-wrap items-center justify-between gap-2">
            {uid && !loading && !loadError && !saved?.linkedVnId ? <>
              {discard ? <div className="discard-controls" role="group" aria-label="Unsaved game changes">
                <p role="status">Discard unsaved changes?</p>
                <button type="button" className="anilog-control" autoFocus onClick={() => setDiscard(false)}>Keep editing</button>
                <button type="button" className="anilog-control !text-rose-200" onClick={onClose}>Discard</button>
              </div> : removing ? <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Remove this game from your library?</span>
                <button type="button" className="anilog-control !text-rose-200" disabled={busy} onClick={() => void persist(true)}>Remove game</button>
                <button type="button" className="anilog-control" disabled={busy} onClick={() => setRemoving(false)}>Cancel</button>
              </div> : <>
                {saved && <button type="button" className="anilog-control !text-rose-200" disabled={busy} onClick={() => setRemoving(true)}>Remove</button>}
                <button type="submit" aria-keyshortcuts="Meta+Enter Control+Enter" title="Save with ⌘ or Ctrl + Enter" className="anilog-control ml-auto !bg-white !text-black" disabled={busy}>{busy ? 'Saving…' : saved ? 'Update log' : 'Add to my games'}</button>
              </>}
            </> : !uid && onSignIn && <button type="button" onClick={onSignIn} className="anilog-control">Sign in to track</button>}
          </div>
        </form>
      </motion.div>
    </motion.div>
  </div>, document.body);
}
