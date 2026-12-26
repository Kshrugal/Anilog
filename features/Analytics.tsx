import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, ChartNoAxesCombined, BarChart3, CalendarDays, ChevronDown, Pencil, RotateCcw, Search, Settings2, Star, X, Clock3, Layers3, Check, BookOpen, Tv, Gamepad2 } from 'lucide-react';
import { analyticsMedia, analyze, reviewMatches, entryId, exactTime, gameBacklog, statusOf, type LibraryEntry } from '../services/analytics';
import { useFranchiseCatalogue } from './useFranchiseCatalogue';
import type { FranchiseChange } from '../services/franchise-settings';
import { FranchiseExplorer, FranchiseMap } from './FranchiseExplorer';
import { StatsPatterns, StatsTimeline } from './StatsHistory';
import { Wrapped } from './Wrapped';
import { scorePatterns } from '../services/stats-insights';
import { StatsRatings } from './StatsInsights';

const hours = (minutes: number) => minutes > 0 && minutes < 6 ? exactTime(minutes) : `${(minutes / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })}h`;
const button = 'px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const input = 'anilog-control';
const cover = (entry: LibraryEntry) => entry.imageUrl || entry.attributes?.posterImage?.small;
const views = [
  ['overview', 'Overview', BarChart3], ['ratings', 'Ratings', Star], ['franchises', 'Franchises', Layers3],
  ['timeline', 'Timeline', CalendarDays], ['patterns','Insights',ChartNoAxesCombined], ['wrapped','Wrapped',Sparkles],
] as const;
const mediaLabels = { anime: 'Anime', manga: 'Manga', vn: 'Visual novels', game: 'Games' } as const;
const formats = ['all', ...Object.keys(mediaLabels)];
const countLabel = (count: number, unit: string) => `${count.toLocaleString()} ${unit}${count === 1 ? '' : 's'}`;
const backlogPageSize = 6;

function GameBacklog({ entries, minutesFor, renderEntries }: {
  entries: LibraryEntry[];
  minutesFor: (entry: LibraryEntry) => number;
  renderEntries: (entries: LibraryEntry[]) => React.ReactNode;
}) {
  const backlog = useMemo(() => gameBacklog(entries), [entries]);
  const [status, setStatus] = useState<'planned' | 'paused' | null>(null);
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<'title' | 'playtime' | null>(null);
  const [page, setPage] = useState(0);
  const active = status ?? (backlog.planned.length || !backlog.paused.length ? 'planned' : 'paused');
  const sort = order ?? (active === 'planned' ? 'title' : 'playtime');
  const term = query.trim().toLocaleLowerCase();
  const titles = backlog[active].filter(entry => String(entry.title).toLocaleLowerCase().includes(term)).sort((a, b) =>
    (sort === 'playtime' ? minutesFor(b) - minutesFor(a) : 0) || String(a.title).localeCompare(String(b.title)));
  const lastPage = Math.max(0, Math.ceil(titles.length / backlogPageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const first = currentPage * backlogPageSize;
  const completion = backlog.started ? 100 * backlog.completed / backlog.started : 0;

  return <section className="stats-panel space-y-3" aria-label="Game backlog">
    <div className="stats-panel-heading"><h2>Game backlog</h2><span>{backlog.started ? `${backlog.completed.toLocaleString()} of ${backlog.started.toLocaleString()} started games completed` : 'No started games yet'}</span></div>
    {backlog.started > 0 && <div className="stats-progress" role="progressbar" aria-label="Started games completed" aria-valuenow={Math.round(completion)}>
      <span style={{ width: `${completion}%` }} />
    </div>}
    <div className="anilog-segments stats-nav-small" role="group" aria-label="Backlog status">
      {(['planned', 'paused'] as const).map(value => <button key={value} type="button" aria-pressed={active === value}
        onClick={() => { setStatus(value); setPage(0); }}>{value === 'planned' ? 'Planned' : 'Paused'} <span className="tabular-nums opacity-70">{backlog[value].length.toLocaleString()}</span></button>)}
    </div>
    <div className="stats-controls">
      <label className="anilog-search-field"><Search size={16} aria-hidden="true" />
        <input className={input} type="search" aria-label="Search game backlog" placeholder="Search backlog" value={query}
          onChange={event => { setQuery(event.target.value); setPage(0); }} />
      </label>
      <select className={input} aria-label="Sort game backlog" value={sort} onChange={event => { setOrder(event.target.value === 'playtime' ? 'playtime' : 'title'); setPage(0); }}>
        <option value="title">Title A–Z</option><option value="playtime">Most played</option>
      </select>
    </div>
    {titles.length ? renderEntries(titles.slice(first, first + backlogPageSize))
      : <p className="py-2 text-sm text-gray-400" role="status">{term ? 'No games match this search.' : `No ${active} games.`}</p>}
    {lastPage > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
      <span className="text-xs tabular-nums text-gray-400" role="status">{first + 1}–{Math.min(first + backlogPageSize, titles.length)} of {titles.length.toLocaleString()}</span>
      <div className="flex gap-2">
        <button type="button" className={input} aria-label="Previous backlog page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <button type="button" className={input} aria-label="Next backlog page" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>Next</button>
      </div>
    </div>}
  </section>;
}

export function AnalyticsDashboard({ onCompareGroup, initialEntry, entries, userId, onSelect, title = 'Your Stats', editableGroups = true, onChangeGroup }: { onCompareGroup?: (group: { name: string; entries: LibraryEntry[]; id:string; grouping:"franchise"|"universe" }) => void; initialEntry?: string; onChangeGroup?: (items: LibraryEntry[], change: FranchiseChange) => Promise<void>; entries: LibraryEntry[]; userId: string; onSelect: (entry: LibraryEntry) => void; title?: string; editableGroups?: boolean }) {
  const preferencesKey = `anilog:stats-view:${userId}`;
  const [savedPreferences] = useState(() => {
    if (!editableGroups) return null;
    try {
      const stored = JSON.parse(localStorage.getItem(preferencesKey) || 'null');
      return stored?.remember === true ? stored : null;
    } catch { return null; }
  });
  const [tab, setTab] = useState('overview');
  const [grouping, setGrouping] = useState<'franchise' | 'universe'>(savedPreferences?.grouping === 'franchise' ? 'franchise' : 'universe');
  const visibleEntries = useMemo(() => entries.filter(entry => !entry.hiddenFromStats), [entries]);
  const hidden = useMemo(() => editableGroups ? entries.filter(entry => entry.hiddenFromStats) : [], [editableGroups, entries]);
  const { catalogue, state: catalogueState, retry: retryCatalogue } = useFranchiseCatalogue(visibleEntries);
  const [format, setFormat] = useState<string>(formats.includes(savedPreferences?.format) ? savedPreferences.format : 'all');
  const [repeats, setRepeats] = useState(savedPreferences?.repeats === true);
  const [gameStatus, setGameStatus] = useState('all');
  const [bucket, setBucket] = useState<number | null>(null);
  const [metric, setMetric] = useState('time');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<LibraryEntry | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [storageError, setStorageError] = useState('');
  const [overrides] = useState<Record<string, string>>(() => {
    if (!editableGroups) return {};
    try { const parsed = JSON.parse(localStorage.getItem(`anilog:franchises:${userId}`) || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'string')) as Record<string, string> : {}; } catch { return {}; }
  });
  const [editorTrigger, setEditorTrigger] = useState<HTMLButtonElement | null>(null);
  const [remember, setRemember] = useState(Boolean(savedPreferences));
  const [preferenceError, setPreferenceError] = useState(false);
  const [anchor, setAnchor] = useState(initialEntry || '');
  const [mapOpen, setMapOpen] = useState(true);
  const [origin, setOrigin] = useState<{ y: number; button: Element | null } | null>(null);
  useEffect(() => {
    if (!editableGroups || !remember) return;
    try {
      localStorage.setItem(preferencesKey, JSON.stringify({ remember, format, grouping, repeats }));
    } catch { /* Browser storage can be disabled while the dashboard is open. */ }
  }, [editableGroups, remember, format, grouping, repeats, preferencesKey]);

  function changeRemember(next: boolean) {
    try {
      if (next) localStorage.setItem(preferencesKey, JSON.stringify({ remember: next, format, grouping, repeats }));
      else localStorage.removeItem(preferencesKey);
      setRemember(next);
      setPreferenceError(false);
    } catch { setPreferenceError(true); }
  }
  function changeFormat(next: string) {
    setFormat(next);
    setBucket(null);
    setGameStatus('all');
  }
  const selectedRows = useMemo(() => visibleEntries.filter(e => format === 'all' || analyticsMedia(e) === format), [visibleEntries, format]);
  const stats = useMemo(() => analyze(selectedRows, overrides, repeats, { catalogue, grouping }), [selectedRows, overrides, repeats, catalogue, grouping]);
  const filtered = stats.entries;
  const possible = useMemo(() => editableGroups ? reviewMatches(filtered) : [], [filtered, editableGroups]);
  const rankingOpen = tab === 'franchises';
  const groups = useMemo(() => !rankingOpen ? [] : stats.groups.filter(g => !query || `${g.name} ${g.entries.map(e => e.title).join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).sort((a, b) => metric === 'titles' ? b.entries.length - a.entries.length : metric === 'score' ? average(b.scores) - average(a.scores) : b.minutes - a.minutes), [rankingOpen, stats, query, metric]);
  const entire = useMemo(() => anchor && format !== 'all' ? analyze(visibleEntries, overrides, repeats, { catalogue, grouping }) : stats,
    [anchor, format, visibleEntries, overrides, repeats, catalogue, grouping, stats]);
  const anchorCopies = anchor && entire.duplicates.find(rows => rows.some(row => entryId(row) === anchor));
  const active = anchor && entire.groups.find(g => g.entries.some(e=>entryId(e)===anchor || e === anchorCopies?.[0]));
  function explore(group: typeof stats.groups[number]) {
    if (!active) setOrigin({ y:window.scrollY, button:document.activeElement });
    setAnchor(entryId(group.entries[0]));
    requestAnimationFrame(() => {
      const back = document.querySelector<HTMLButtonElement>('.fx-page button');
      back?.focus({preventScroll:true});
      back?.scrollIntoView({block:'start'});
    });
  }
  function leaveGroup() {
    setAnchor('');
    requestAnimationFrame(()=>{
      if (origin?.button instanceof HTMLElement) origin.button.focus({preventScroll:true});
      window.scrollTo(0, origin?.y || 0);
    });
  }
  const timePending = catalogueState.loading && stats.missingAnimeTime > 0;
  const scores = useMemo(()=>scorePatterns(filtered),[filtered]);
  const scoreEntries = scores.bins.find(([value])=>value===bucket)?.[1] || [];
  const genreRows = Object.entries(stats.genres).sort((a, b) => b[1].minutes - a[1].minutes).slice(0, 10);
  const playedGames = useMemo(() => format === 'game' ? filtered.filter(entry => stats.times[entryId(entry)].minutes > 0)
    .sort((a, b) => stats.times[entryId(b)].minutes - stats.times[entryId(a)].minutes || String(a.title).localeCompare(String(b.title))) : [], [filtered, format, stats]);
  const playtimeByStatus = useMemo(() => playedGames.reduce<Record<string, number>>((totals, entry) => {
    const status = statusOf(entry);
    totals[status] = (totals[status] || 0) + stats.times[entryId(entry)].minutes;
    return totals;
  }, {}), [playedGames, stats]);
  const middle = (playedGames.length - 1) / 2;
  const medianPlaytime = playedGames.length
    ? (stats.times[entryId(playedGames[Math.floor(middle)])].minutes + stats.times[entryId(playedGames[Math.ceil(middle)])].minutes) / 2
    : 0;
  const mostPlayed = playedGames.filter(entry => gameStatus === 'all' || statusOf(entry) === gameStatus).slice(0, 6);
  const hasGames = format === 'game' || (format === 'all' && filtered.some(e => analyticsMedia(e) === 'game'));
  const completions = [
    { key: 'anime', label: 'anime', value: stats.completedAnime, Icon: Tv },
    { key: 'manga', label: 'manga', value: stats.completedManga, Icon: BookOpen },
    { key: 'vn', label: 'visual novels', value: stats.completedVns, Icon: BookOpen },
    ...(hasGames ? [{ key: 'game', label: 'games', value: stats.completedGames, Icon: Gamepad2 }] : []),
  ];
  const metrics = [
    ...(format === 'all'
      ? [{ label: 'Completed', value: completions.reduce((total,m)=>total+m.value,0), Icon: Tv }]
      : completions.filter(m=>m.key===format).map(m=>({...m,label:'Completed '+m.label}))),
    ...(format !== 'game' ? [{ label: 'Known time', value: timePending ? 'Updating…' : hours(stats.minutes), Icon: Clock3 }] : []),
    ...(hasGames ? [{ label: 'Game playtime', value: exactTime(stats.gameMinutes), Icon: Clock3 }] : []),
    ...(format === 'game' && playedGames.length ? [{ label: 'Median logged playtime', value: exactTime(medianPlaytime), Icon: BarChart3 }] : []),
    { label: 'Mean score', value: stats.rated ? stats.mean.toFixed(2) : '—', Icon: Star },
  ];
  const [busy, setBusy] = useState(false);
  const [hiding, setHiding] = useState<LibraryEntry[]>([]);
  // Group actions must include the other copies or a hidden title could immediately reappear.
  function withCopies(items: LibraryEntry[]) {
    const selected = new Set(items);
    for (const copies of entire.duplicates) if (selected.has(copies[0])) copies.forEach(row => selected.add(row));
    return [...selected];
  }
  const [hiddenSearch, setHiddenSearch] = useState('');
  async function changeGroup(items: LibraryEntry[], change: FranchiseChange) {
    if (!editableGroups || !onChangeGroup || busy) return;
    setBusy(true);
    setStorageError('');
    try {
      await onChangeGroup(items, change);
      setEditing(null);
      setHiding([]);
    } catch {
      setStorageError(items.length > 250 ? 'Use the media filter to hide up to 250 titles at once.' : 'Could not save these changes. Refresh your library and try again.');
    } finally { setBusy(false); }
  }
  function dismissEditor() {
    if (busy) return;
    setStorageError('');
    setEditing(null);
    setHiding([]);
  }
  const titleList = (items: LibraryEntry[], showPlaytime = false) => <div className="divide-y divide-white/10">
    {items.map(entry => {
      const score = Number(entry.score);
      return <button key={entryId(entry)} onClick={() => onSelect(entry)} className="stats-title-row">
        {cover(entry) && <img src={cover(entry)} alt="" loading="lazy" decoding="async" className="w-9 h-12 rounded object-cover shrink-0" />}
        <span className="flex-1 min-w-0">
          <span className="block text-sm [overflow-wrap:anywhere]">{entry.title}</span>
          <span className="text-xs text-gray-400">
            {({ anime: 'Anime', manga: 'Manga', vn: 'Visual novel', game: 'Game' })[analyticsMedia(entry)]} · {statusOf(entry) === 'watching' ? 'In progress' : statusOf(entry)}
          </span>
        </span>
        <span className="text-sm text-gray-300 shrink-0">{showPlaytime ? exactTime(stats.times[entryId(entry)].minutes) : score > 0 && score <= 10 ? `${score.toLocaleString(undefined, { maximumFractionDigits: 2 })}/10` : 'Unrated'}</span>
      </button>;
    })}
  </div>;
  return <div className="anilog-stats space-y-5 pb-12">
    {active && <FranchiseExplorer key={active.id} group={active} stats={entire} library={entries} catalogue={catalogue}
      context={title+' · All media'+(catalogueState.loading?' · Updating…':'')} compareFriend={onCompareGroup ? ()=>onCompareGroup({...active,grouping}) : undefined} back={leaveGroup} open={explore} select={onSelect}
      edit={editableGroups && onChangeGroup ? (e,button)=>{setEditorTrigger(button);setEditing(e);setGroupDraft((e.franchiseName ?? overrides[entryId(e)]) || active.name);} : undefined}
      hide={editableGroups && onChangeGroup ? button=>{setEditorTrigger(button);setHiding(withCopies(active.entries));} : undefined}/>}
    <div hidden={Boolean(active)} className="space-y-5">
    {anchor && !active && <button className="anilog-control" onClick={leaveGroup}>Group no longer available · Dismiss</button>}
    <header className="flex flex-wrap justify-between gap-3 items-end">
      <div className="min-w-0"><h1 className="text-3xl font-bold [overflow-wrap:anywhere]">{title}</h1><p className="text-gray-400 text-sm mt-1">{countLabel(filtered.length, 'title')} · {stats.rated.toLocaleString()} rated</p></div>
      <label className="stats-media"><span className="sr-only">Stats media</span><select className={input} aria-label="Stats media" value={format} onChange={e => changeFormat(e.target.value)}><option value="all">All media</option>{Object.entries(mediaLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
    </header>
    <nav aria-label="Analytics views" className="anilog-segments stats-nav">
      {views.filter(([id])=>id!=='wrapped'||editableGroups).map(([id, label, Icon]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}><Icon size={16} aria-hidden="true" />{label}</button>)}
    </nav>
    <details className="stats-disclosure">
      <summary><Settings2 size={16} aria-hidden="true" /> View settings {repeats && <span className="text-xs text-gray-300">· Rewatches included</span>}</summary>
      <div className="grid gap-3 px-4 pb-4 text-sm text-gray-300">
        <label className="flex items-center gap-2"><input type="checkbox" checked={repeats} onChange={e => setRepeats(e.target.checked)} />Include logged anime rewatches</label>
        {editableGroups && <label className="flex items-center gap-2"><input type="checkbox" checked={remember} onChange={e => changeRemember(e.target.checked)} />Remember my Stats preferences on this browser</label>}
        {editableGroups && preferenceError && <p className="text-xs text-amber-200" role="alert">Browser storage is unavailable.</p>}
      </div>
    </details>
    {tab === 'overview' && <>
      <dl className="stats-metrics stats-panel">
        {metrics.map(({ label, value, Icon }) => <div key={label} className="stats-metric">
          <dt><Icon size={16} aria-hidden="true" />{label}</dt>
          <dd>{typeof value === 'number' ? value.toLocaleString() : value}
          </dd>
        </div>)}
        {format === 'all' && <div className="stats-completions">
          <dt>Completed by medium</dt>
          {completions.map(({label,value,Icon})=><dd key={label}><Icon size={14} aria-hidden="true"/>{value} {label}</dd>)}
        </div>}
      </dl>
      {!timePending && (stats.missingAnimeTime + stats.missingVnTime + stats.missingGameTime > 0) && <p className="text-xs text-amber-200">{countLabel(stats.missingAnimeTime + stats.missingVnTime + stats.missingGameTime, 'title')} missing time data</p>}
    </>}
    {tab === 'ratings' && <StatsRatings scores={scores} groups={stats.groups} explore={explore} key={format} entries={filtered} onSelect={onSelect} />}
    {(tab === 'overview' || tab === 'franchises' || tab === 'wrapped') && <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 items-center">
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-gray-400">Group by</span>
        <div className="anilog-segments stats-nav-small" role="group" aria-label="Group franchises by">{(['universe', 'franchise'] as const).map(value => <button key={value} aria-pressed={grouping === value} onClick={() => setGrouping(value)}>{value === 'universe' ? 'Universe' : 'Series'}</button>)}</div>
      </div>
      <div className="flex items-center gap-2 text-xs text-gray-400"><span role="status">{catalogueState.loading ? `Checking catalogue relationships · ${catalogueState.done}/${catalogueState.total}` : `${catalogueState.done}/${catalogueState.total} catalogue identities checked`}</span><button type="button" title="Check catalogue relationships" aria-label="Check catalogue relationships" disabled={catalogueState.loading || !catalogueState.total} onClick={retryCatalogue} className="anilog-control size-11 shrink-0 !p-0"><RotateCcw size={15} aria-hidden="true" /></button></div>
      {catalogueState.error && <p role="alert" className="basis-full text-xs text-amber-300">{catalogueState.error} Reviewed identities and cached relationships remain available.</p>}
    </div>}
    {editableGroups && tab === 'overview' && (stats.duplicates.length > 0 || possible.length > 0) &&
      <details className="stats-disclosure text-sm">
        <summary>Review catalogue matches · {stats.duplicates.length + possible.length}</summary>
        <div className="px-4 pb-4 space-y-4">
          {stats.duplicates.length > 0 && <p className="text-xs text-gray-300">Verified copies count once. Stats use the latest edit. Both logs stay in your library.</p>}
          {[...stats.duplicates, ...possible].map((rows, index) => {
            const confirmed = index < stats.duplicates.length;
            return <section key={index} className="border-t border-white/10 pt-3">
              <h3 className="font-semibold">{confirmed ? 'Same release' : 'Similar names · counted separately'}</h3>
              {rows.map((row,i) => <div key={entryId(row)} className="flex items-center gap-2 py-1">
                <button type="button" className="min-w-0 flex-1 text-left py-2" onClick={()=>onSelect(row)}>
                  <span className="block break-words">{row.title}</span>
                  <span className="text-xs text-gray-400">{confirmed && (i ? 'Excluded · ' : 'Counted · ')}
                    {/^\d+$/.test(entryId(row)) ? 'Kitsu ' : ''}{entryId(row)} · {statusOf(row)} · {Number(row.score)>0 ? row.score+'/10' : 'Unrated'}</span>
                </button>
                {onChangeGroup && <button type="button" className="anilog-control" disabled={busy}
                  onClick={event=>{setEditorTrigger(event.currentTarget);setHiding([row]);}}>Hide copy</button>}
              </div>)}
            </section>;
          })}
        </div>
      </details>}
    {tab === 'overview' && <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="stats-panel">
          <div className="stats-panel-heading"><h2>Rating distribution</h2><span>Median {stats.rated ? stats.median.toFixed(2) : '—'} · {stats.rated} rated</span></div>
          {scores.count ? <div className="stats-score-chart" role="group" aria-label="Exact score distribution">
            {scores.bins.map(([value,items]) => <button key={value} aria-label={`Score ${value}: ${countLabel(items.length,'title')}`} aria-pressed={bucket===value}
              onClick={()=>setBucket(bucket===value?null:value)} className="stats-score-bin" title={`${value}/10 · ${countLabel(items.length,'title')} · ${Math.round(100*items.length/stats.rated)}%`}>
              <span className="stats-score-track" aria-hidden="true"><span className="stats-score-fill" style={{height:items.length/scores.peak*100+'%'}}/><span className="stats-score-count" style={{bottom:items.length/scores.peak*100+'%'}}>{items.length}</span></span>
              <span>{value}</span>
            </button>)}
          </div> : <p className="py-5 text-sm text-gray-400">Rate a title to see its score here.</p>}
          {scores.modes.length>0 && <p className="mt-3 text-xs text-gray-300">Most frequent · {scores.modes.join(' / ')} · {scores.peak} {scores.modes.length>1?'each':'titles'}</p>}
          {bucket !== null && <div className="mt-3 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between text-xs text-gray-300"><span>Rated {bucket}/10 · {countLabel(scoreEntries.length,"title")}</span><button className="grid size-10 place-items-center rounded-lg hover:bg-white/5" onClick={() => setBucket(null)} aria-label="Clear score filter"><X size={15} /></button></div>
            <div className="max-h-72 overflow-y-auto">{scoreEntries.length ? titleList(scoreEntries) : <p className="text-sm text-gray-400 py-4">No titles with this score.</p>}</div>
          </div>}
        </section>
        <section className="stats-panel">
          <div className="stats-panel-heading">
            <h2>Library mix</h2>
            <span>{(format === 'all' || format === 'anime') && countLabel(stats.episodes, 'episode')}{format === 'all' && ' · '}{(format === 'all' || format === 'manga') && countLabel(stats.chaptersRead, 'chapter')}</span>
          </div>
          <div className="stats-status-ribbon" aria-hidden="true">{Object.entries(stats.statuses).map(([status, count]) => count > 0 && <span key={status} data-status={status} style={{ flex: count }} />)}</div>
          <dl className="stats-status-grid">{Object.entries(stats.statuses).map(([status, count]) => <div key={status}>
            <dt><span className="stats-status-dot" data-status={status} />{status === 'watching' ? format === 'game' ? 'Playing' : 'In progress' : status}</dt><dd>{count.toLocaleString()}</dd>
          </div>)}</dl>
        </section>
      </div>
      <section className="stats-panel">
        <div className="stats-panel-heading mb-3"><h2>Franchise map</h2><button onClick={() => { setQuery(''); setTab('franchises'); }} className="stats-link min-h-10 text-sm">All franchises</button></div>
        <FranchiseMap groups={stats.groups} times={stats.times} open={explore}/>
      </section>
      {playedGames.length > 0 && <section className="stats-panel space-y-3">
        <div className="stats-panel-heading"><h2>Most played games</h2><span>{countLabel(playedGames.length, 'game')} with playtime</span></div>
        <div className="anilog-segments stats-nav-small" role="group" aria-label="Filter playtime by status">
          {[['all', 'All', stats.gameMinutes], ...Object.entries(playtimeByStatus).map(([status, minutes]) => [
            status, status === 'watching' ? 'Playing' : status[0].toUpperCase() + status.slice(1), minutes,
          ])].map(([value, label, minutes]) => <button key={value} type="button" aria-pressed={gameStatus === value}
            onClick={() => setGameStatus(String(value))}>{label} <span className="tabular-nums opacity-70">{exactTime(Number(minutes))}</span></button>)}
        </div>
        {mostPlayed.length ? titleList(mostPlayed, true) : <p className="text-sm text-gray-400">No playtime logged for this status.</p>}
      </section>}
      {format === 'game' && filtered.length > 0 && <GameBacklog entries={filtered} minutesFor={entry => stats.times[entryId(entry)].minutes}
        renderEntries={items => titleList(items, true)} />}
      {genreRows.length > 0 && <section className="stats-panel">
        <div className="stats-panel-heading mb-4"><h2>Time by genre</h2></div>
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{genreRows.map(([name, row]) => <div key={name} className="space-y-1.5">
          <div className="flex justify-between gap-3 text-sm"><span>{name} <span className="text-xs text-gray-400">{countLabel(row.count, 'title')}</span></span><strong className="tabular-nums text-gray-200">{hours(row.minutes)}</strong></div>
          <div className="stats-progress" aria-hidden="true"><span style={{ width: `${row.minutes / Math.max(1, genreRows[0][1].minutes) * 100}%` }} /></div>
        </div>)}</div>
        <details className="stats-disclosure mt-4"><summary>How genre time is counted</summary><p className="px-4 pb-3 text-xs text-gray-300">A title can have several genres, so these totals overlap. {countLabel(filtered.filter(e => !e.genres?.length).length, 'listing')} without saved genre metadata.</p></details>
      </section>}
    </div>}
    {tab === 'franchises' && <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2>Franchise rankings</h2><span>{grouping === 'universe' ? countLabel(groups.length, 'universe') : `${groups.length.toLocaleString()} series`}</span></div>
      <div className="stats-controls"><label className="anilog-search-field"><Search size={16} aria-hidden="true" /><input aria-label="Search franchises" placeholder="Search franchises or titles" className={input} value={query} onChange={e => setQuery(e.target.value)} /></label><select aria-label="Rank franchises by" value={metric} onChange={e => setMetric(e.target.value)} className={input}><option value="time">Time invested</option><option value="titles">Title count</option><option value="score">Mean score</option></select></div>
      <button className="anilog-control" aria-expanded={mapOpen} onClick={()=>setMapOpen(!mapOpen)}><Layers3 size={16}/> {mapOpen?'Close':'Explore'} map</button>
      {mapOpen && <FranchiseMap groups={groups} times={stats.times} open={explore}/>}
      {editableGroups && hidden.length > 0 && <details className="stats-disclosure text-sm">
        <summary>Hidden from Stats and profile · {hidden.length}</summary>
        <div className="px-4 pb-4 space-y-2">
          <p className="text-xs text-gray-300">Restored titles follow your library visibility.</p>
          {hidden.length > 6 && <input className="anilog-control w-full" type="search" aria-label="Find hidden titles" placeholder="Find hidden titles" value={hiddenSearch} onChange={e => setHiddenSearch(e.target.value)} />}
          <div className="max-h-72 overflow-y-auto divide-y divide-white/10">{hidden.filter(e => hidden.length <= 6 || e.title.toLowerCase().includes(hiddenSearch.toLowerCase())).map(e =>
            <div key={entryId(e)} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 break-words">{e.title} <small className="text-gray-400">{mediaLabels[analyticsMedia(e)]}</small></span>
              <button className="anilog-control shrink-0" disabled={busy} onClick={() => changeGroup([e], { hiddenFromStats: false })}>Restore</button></div>)}</div>
        </div>
      </details>}
      {storageError && !editing && !hiding.length && <p role="alert" className="text-amber-300 text-sm">{storageError}</p>}
      {groups.map(g => <details key={g.id} className="stats-franchise">
        <summary className="stats-franchise-heading">
          <ChevronDown size={15} className="stats-franchise-chevron shrink-0" aria-hidden="true" />
          {cover(g.entries[0]) && <img src={cover(g.entries[0])} alt="" loading="lazy" decoding="async" className="w-9 h-12 rounded object-cover shrink-0" />}
          <div className="flex-1 min-w-0"><span className="text-sm font-semibold [overflow-wrap:anywhere]">{g.name}</span>
            <p className="text-xs text-gray-300 mt-1">{countLabel(g.entries.length, 'listing')} · {g.completed.toLocaleString()} completed · {g.scores.length ? `${average(g.scores).toFixed(2)} mean` : 'Unrated'}</p>
            {g.franchises.length > 1 && <p className="text-xs stats-link mt-1">{g.franchises.length} connected series</p>}
          </div>
          <span className="text-sm font-semibold shrink-0 text-right tabular-nums">{g.minutes || !g.unknownTimeCount ? hours(g.minutes) : 'Unlogged'}{g.unknownTimeCount > 0 && <span className="block text-[11px] font-normal text-amber-200 mt-1">{g.unknownTimeCount} missing time</span>}</span>
        </summary>
        <div className="px-2 sm:px-4 pb-3">
          <button className="anilog-control mb-3 mr-2" onClick={()=>explore(g)}>Explore {grouping === 'universe'?'universe':'series'} ↗</button>
          {editableGroups && <button type="button" className="anilog-control mb-3" onClick={event => { setEditorTrigger(event.currentTarget); setHiding(withCopies(g.entries)); }}>Hide from Stats and profile</button>}
          {g.franchises.length > 1 && <p className="text-xs text-gray-400 mb-3">{g.franchises.join(' · ')}</p>}
          {g.minutesByMedia.game > 0 && Object.values(g.minutesByMedia).filter(minutes => minutes > 0).length > 1 &&
            <dl aria-label="Time by media" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-300">
              {Object.entries(mediaLabels).filter(([media]) => g.minutesByMedia[media] > 0).map(([media, label]) =>
                <div key={media} className="flex items-baseline gap-1.5"><dt>{label}</dt><dd className="font-semibold tabular-nums">{exactTime(g.minutesByMedia[media])}</dd></div>)}
            </dl>}
          {g.entries.map(e => { const time = stats.times[entryId(e)]; return <div key={entryId(e)} className="flex gap-1 sm:gap-2 items-center border-t border-white/10">
            <div className="flex-1 min-w-0">{titleList([e])}</div>
            <span title={time.basis} className={`text-xs whitespace-nowrap tabular-nums ${time.unknown ? 'text-amber-200/80' : 'text-gray-300'}`}>{time.unknown ? analyticsMedia(e) !== 'anime' ? 'Not logged' : 'Unknown' : exactTime(time.minutes)}</span>
            {editableGroups && <button className="grid size-10 place-items-center rounded-lg text-gray-300 hover:bg-white/5 hover:text-white shrink-0" title="Edit franchise group" aria-label={`Edit group for ${e.title}`} onClick={event => { setEditorTrigger(event.currentTarget); setEditing(e); setGroupDraft((e.franchiseName ?? overrides[entryId(e)]) || g.name); }}><Pencil size={15} /></button>}
          </div>; })}
          <details className="mt-3 text-xs text-gray-400"><summary className="cursor-pointer py-2">Grouping evidence</summary><div className="divide-y divide-white/5">{g.entries.map(e => { const membership = stats.memberships[entryId(e)]; return <div key={entryId(e)} className="py-3 space-y-1"><p className="text-gray-200">{e.title}</p><p>{membership.basis}{membership.creators.length ? ` · ${membership.creators.join(', ')}` : ''}</p>{membership.source && <a href={membership.source} target="_blank" rel="noreferrer" className="text-cyan-300 underline">Source</a>}</div>; })}</div></details>
        </div>
      </details>)}{!groups.length && <p className="text-gray-400 py-4">No matching franchises.</p>}
      <details className="stats-disclosure text-xs"><summary>How rankings work</summary><p className="px-4 pb-3 text-gray-300">Only saved library entries contribute to totals.{editableGroups ? ' Custom names follow each title’s sharing settings.' : ''}</p></details>
    </section>}
    {tab === 'wrapped' && editableGroups && <Wrapped key={userId+format} entries={filtered} stats={stats} ownerId={userId}
      scope={mediaLabels[format] || 'All media'} groupLabel={grouping==='universe'?'universe':'series'} open={explore} select={onSelect} loading={catalogueState.loading}/>}
    {tab === 'timeline' && <StatsTimeline key={userId+format+editableGroups} entries={filtered} stats={stats} ownerId={editableGroups?userId:undefined} onSelect={onSelect}/>}
    {tab === 'patterns' && <StatsPatterns entries={filtered} stats={stats} catalogue={catalogue} open={explore} onSelect={onSelect}/>}
    {!filtered.length && <p className="py-4 text-sm text-gray-400">No listings for this media filter yet.</p>}
    <details className="stats-disclosure text-xs text-gray-300"><summary>Counting & estimates</summary><div className="space-y-3 px-4 pb-4 leading-relaxed max-w-3xl">
      <p>Completed anime counts each distinct anime marked Completed. Verified AniList and Kitsu records for the same release count once. Separately catalogued seasons, films, and specials each count as a title. Manga, visual novels, and games have their own counters. The same release counts once across time, scores and history.</p>
      {stats.completedAnimeListings !== stats.completedAnime && <p>{stats.completedAnimeListings.toLocaleString()} completed anime entries correspond to {countLabel(stats.completedAnime, 'distinct anime title')} after matching catalogue IDs.</p>}
      <p>Grouping uses AniList source, adaptation, sequel and spin-off relationships, official VNDB relations, exact provider mappings, and reviewed franchise aliases. Universe view brings related series together. Series view separates the individual branches. Reviewed game identities join the same franchise and universe totals. External catalogue entries are relationship context only and never add untracked titles or time.</p>
      <p>Original creators and VN developers provide supporting evidence. A shared director, animation studio, composer, character cameo or generic OTHER relationship never automatically merges franchises. Unconfirmed title fallbacks remain explicitly identified under Grouping evidence; catalogue coverage is not a guarantee of perfect taxonomy. {editableGroups ? 'Save a custom name to use it across devices and on shared titles.' : 'This public view does not apply a visitor’s personal grouping overrides.'}</p>
      <p>The old title-based counter would group your completed anime into {stats.legacyCompletedGroups} series. This figure is shown for comparison.</p>
      <p>Anime time uses each listing’s catalogue runtime and episode count, with saved duration metadata only when the catalogue is missing a runtime. Completed finished listings count their full episode total; in-progress listings count recorded episodes only. Airing shows never add future unaired episodes. Series use the catalogue’s general per-episode duration, so unusual-length episodes, skipped credits, and unlogged rewatches can differ from actual viewing time. There is no universal 24-minute assumption. {repeats ? 'Logged repeat counts add full known finished anime episode totals.' : 'Rewatches are excluded unless enabled above.'}</p>
      <p>Manga time uses the reading time you log. Chapter counts never add estimated hours.</p>
      <p>Game time uses saved playtime. Playing and Replaying both count as in progress. A game appears on the completion timeline once it has a saved finish date and is marked Completed.</p>
      <p>Visual-novel time uses logged playtime only, never reading percentage or guessed length. {stats.missingVnTime} non-planned novels have no logged hours. Ratings exclude zero, invalid and out-of-range values. Each bar shows one exact score, including decimal ratings.</p>
    </div></details>
    </div>
    {hiding.length > 0 && <FranchiseEditor returnFocus={editorTrigger} onDismiss={dismissEditor}>
      <div className="p-5 space-y-4">
        <h2 className="font-semibold">Hide {countLabel(hiding.length, 'title')} from Stats and profile?</h2>
        <ul className="max-h-48 overflow-auto text-sm text-gray-300">{hiding.map(e => <li key={entryId(e)} className="break-words">{e.title}</li>)}</ul>
        <p className="text-sm text-gray-300">These titles stay in your library. They won’t count toward totals or appear on your profile or Compare. New updates stay private. Past Social posts stay visible.</p>
        {hiding.some(e => analyticsMedia(e) === 'game') && <p className="text-sm text-gray-300">Linked games can still sync privately.</p>}
        {storageError && <p role="alert">{storageError}</p>}
        <div className="flex justify-end gap-2"><button className="anilog-control" disabled={busy} onClick={dismissEditor}>Cancel</button>
          <button className="anilog-control !bg-white !text-black" disabled={busy} onClick={() => changeGroup(hiding, { hiddenFromStats: true })}>{busy ? 'Saving…' : 'Hide'}</button></div>
      </div>
    </FranchiseEditor>}
    {editing && !hiding.length && <FranchiseEditor returnFocus={editorTrigger} onDismiss={dismissEditor}>
      <form onSubmit={e => { e.preventDefault(); if (groupDraft.trim()) changeGroup(withCopies([editing]), { franchiseName: groupDraft.trim() }); }} className="p-5 space-y-4">
        <div className="flex justify-between gap-3"><h2 className="font-semibold">Franchise group</h2><button type="button" onClick={dismissEditor} aria-label="Close group editor"><X size={18} /></button></div>
        <p className="text-sm text-gray-400 break-words">{editing.title}</p>
        <p className="text-sm text-gray-300">Choose an existing group or type a new name. It applies to both views and is visible wherever you share this title.</p>
        <input autoFocus required maxLength={120} aria-label="Franchise name" list="franchise-names" value={groupDraft} onChange={e => setGroupDraft(e.target.value)} className={`${input} w-full`} />
        <datalist id="franchise-names">{[...new Set(stats.groups.map(g => g.name))].map(name => <option key={name} value={name} />)}</datalist>
        <button type="button" className="stats-link text-sm" disabled={busy} onClick={() => setHiding(withCopies([editing]))}>Hide this title from Stats and profile</button>
        {storageError && <p role="alert">{storageError}</p>}
        <div className="flex justify-between gap-3"><button type="button" disabled={busy} onClick={() => changeGroup(withCopies([editing]), { franchiseName: '' })} className={`${button} flex gap-2 items-center text-gray-400`}><RotateCcw size={15} />Reset</button><button type="submit" disabled={busy || !groupDraft.trim()} className={`${button} bg-cyan-300 text-black flex gap-2 items-center`}><Check size={15} />Save group</button></div>
      </form>
    </FranchiseEditor>}
  </div>;
}
function FranchiseEditor({ children, returnFocus, onDismiss }: { children: React.ReactNode; returnFocus: HTMLElement | null; onDismiss: () => void }) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      const target = returnFocus?.isConnected ? returnFocus : previousFocus instanceof HTMLElement && previousFocus.isConnected ? previousFocus : document.querySelector<HTMLInputElement>('input[aria-label="Search franchises"]');
      target?.focus({ preventScroll: true });
    };
  }, [returnFocus]);
  return <dialog ref={dialogRef} aria-label="Edit franchise group" className="anilog-glass m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto rounded-xl p-0 text-white backdrop:bg-black/80" onCancel={event => { event.preventDefault(); onDismiss(); }} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onDismiss();
  }}>{children}</dialog>;
}
function average(values: number[]) { return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0; }
