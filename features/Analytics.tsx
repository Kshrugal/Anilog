import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarDays, ChevronDown, ClipboardList, Flag, Pencil, RotateCcw, Search, Settings2, Star, Timer, X, Clock3, Layers3, Check, BookOpen, Tv } from 'lucide-react';
import { analyze, entryId, exactTime, remainingAnime, statusOf, visualNovel, mangaEntry, type LibraryEntry } from '../services/analytics';
import { useFranchiseCatalogue } from './useFranchiseCatalogue';
import { RuntimeAudit } from './RuntimeAudit';
import { StatsHighlights, StatsRatings } from './StatsInsights';

const hours = (minutes: number) => `${(minutes / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })}h`;
const button = 'px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const input = 'anilog-control';
const cover = (entry: LibraryEntry) => entry.imageUrl || entry.attributes?.posterImage?.small;
const views = [
  ['overview', 'Overview', BarChart3], ['highlights', 'Highlights', Flag], ['ratings', 'Ratings', Star], ['franchises', 'Franchises', Layers3],
  ['timeline', 'Timeline', CalendarDays], ['lab', 'Time Lab', Timer], ['runtimes', 'Runtimes', ClipboardList],
] as const;
const formats = ['all', 'anime', 'manga', 'vn'];
const completionDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const countLabel = (count: number, unit: string) => `${count.toLocaleString()} ${unit}${count === 1 ? '' : 's'}`;

export function AnalyticsDashboard({ entries, userId, onSelect, title = 'Your Stats', editableGroups = true }: { entries: LibraryEntry[]; userId: string; onSelect: (entry: LibraryEntry) => void; title?: string; editableGroups?: boolean }) {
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
  const { catalogue, state: catalogueState, retry: retryCatalogue } = useFranchiseCatalogue(entries);
  const [format, setFormat] = useState<string>(formats.includes(savedPreferences?.format) ? savedPreferences.format : 'all');
  const [repeats, setRepeats] = useState(savedPreferences?.repeats === true);
  const [bucket, setBucket] = useState<number | null>(null);
  const [year, setYear] = useState('all');
  const [metric, setMetric] = useState('time');
  const [query, setQuery] = useState('');
  const [daily, setDaily] = useState([15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180].includes(savedPreferences?.daily) ? Number(savedPreferences.daily) : 45);
  const [scope, setScope] = useState('active');
  const [editing, setEditing] = useState<LibraryEntry | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [storageError, setStorageError] = useState('');
  const [overrides, setOverrides] = useState<Record<string, string>>(() => {
    if (!editableGroups) return {};
    try { const parsed = JSON.parse(localStorage.getItem(`anilog:franchises:${userId}`) || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'string')) as Record<string, string> : {}; } catch { return {}; }
  });
  const [editorTrigger, setEditorTrigger] = useState<HTMLButtonElement | null>(null);
  const [showMissingRuntimes, setShowMissingRuntimes] = useState(false);
  const [remember, setRemember] = useState(Boolean(savedPreferences));
  const [preferenceError, setPreferenceError] = useState(false);
  useEffect(() => {
    if (!editableGroups || !remember) return;
    try {
      localStorage.setItem(preferencesKey, JSON.stringify({ remember, format, grouping, repeats, daily }));
    } catch { /* Browser storage can be disabled while the dashboard is open. */ }
  }, [editableGroups, remember, format, grouping, repeats, daily, preferencesKey]);

  function changeRemember(next: boolean) {
    try {
      if (next) localStorage.setItem(preferencesKey, JSON.stringify({ remember: next, format, grouping, repeats, daily }));
      else localStorage.removeItem(preferencesKey);
      setRemember(next);
      setPreferenceError(false);
    } catch { setPreferenceError(true); }
  }
  function changeFormat(next: string) {
    setFormat(next);
    setBucket(null);
    setYear('all');
  }
  const filtered = useMemo(() => entries.filter(e => format === 'all' || (format === 'manga' ? mangaEntry(e) : format === 'vn' ? visualNovel(e) : !visualNovel(e) && !mangaEntry(e))), [entries, format]);
  const stats = useMemo(() => analyze(filtered, overrides, repeats, { catalogue, grouping }), [filtered, overrides, repeats, catalogue, grouping]);
  const groups = useMemo(() => stats.groups.filter(g => `${g.name} ${g.entries.map(e => e.title).join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).sort((a, b) => metric === 'titles' ? b.entries.length - a.entries.length : metric === 'score' ? average(b.scores) - average(a.scores) : b.minutes - a.minutes), [stats, query, metric]);
  const backlog = useMemo(() => tab === 'lab' ? remainingAnime(filtered.filter(e => scope === 'all' || ['watching', 'paused'].includes(statusOf(e))), catalogue) : null, [tab, filtered, scope, catalogue]);
  const timePending = catalogueState.loading && stats.missingAnimeTime > 0;
  const scoreEntries = bucket === null ? [] : stats.buckets[bucket];
  const maxBucket = Math.max(1, ...stats.buckets.map(b => b.length));
  const genreRows = Object.entries(stats.genres).sort((a, b) => b[1].minutes - a[1].minutes).slice(0, 10);
  const yearRows = Object.entries(stats.years).sort((a, b) => b[0].localeCompare(a[0]));
  const maxYear = Math.max(1, ...yearRows.map(([, row]) => row.entries.length));
  const timeGroups = [...stats.groups].filter(group => group.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, 4);
  const summaryMetrics = [
    ...(format === 'all' || format === 'anime' ? [{ label: 'Completed anime', value: stats.completedAnime, Icon: Tv }] : []),
    ...(format === 'all' || format === 'manga' ? [{ label: 'Completed manga', value: stats.completedManga, Icon: BookOpen }] : []),
    ...(format === 'all' || format === 'vn' ? [{ label: 'Completed novels', value: stats.completedVns, Icon: BookOpen }] : []),
    { label: 'Known time', value: timePending ? 'Updating…' : hours(stats.minutes), Icon: Clock3 },
    { label: 'Mean score', value: stats.rated ? stats.mean.toFixed(2) : '—', Icon: Star },
  ];
  const saveGroup = (reset = false) => {
    const next = { ...overrides };
    if (reset) delete next[entryId(editing)]; else if (groupDraft.trim()) next[entryId(editing)] = groupDraft.trim().slice(0, 120); else return;
    setOverrides(next); setEditing(null);
    try { localStorage.setItem(`anilog:franchises:${userId}`, JSON.stringify(next)); setStorageError(''); } catch { setStorageError('Grouping changes are temporary because browser storage is unavailable.'); }
  };
  const titleList = (items: LibraryEntry[], showDate = false) => <div className="divide-y divide-white/10">
    {items.map(entry => {
      const score = Number(entry.score);
      return <button key={entryId(entry)} onClick={() => onSelect(entry)} className="stats-title-row">
        {cover(entry) && <img src={cover(entry)} alt="" loading="lazy" decoding="async" className="w-9 h-12 rounded object-cover shrink-0" />}
        <span className="flex-1 min-w-0">
          <span className="block text-sm [overflow-wrap:anywhere]">{entry.title}</span>
          <span className="text-xs text-gray-400">
            {visualNovel(entry) ? 'Visual novel' : mangaEntry(entry) ? 'Manga' : 'Anime'} · {showDate
              ? <time dateTime={entry.completedAt}>{completionDate.format(new Date(`${entry.completedAt}T00:00:00Z`))}</time>
              : statusOf(entry) === 'watching' ? 'In progress' : statusOf(entry)}
          </span>
        </span>
        <span className="text-sm text-gray-300 shrink-0">{score > 0 && score <= 10 ? `${score.toLocaleString(undefined, { maximumFractionDigits: 2 })}/10` : 'Unrated'}</span>
      </button>;
    })}
  </div>;
  return <div className="anilog-stats space-y-5 pb-12">
    <header className="flex flex-wrap justify-between gap-3 items-end">
      <div className="min-w-0"><h1 className="text-3xl font-bold [overflow-wrap:anywhere]">{title}</h1><p className="text-gray-400 text-sm mt-1">{countLabel(filtered.length, 'title')} · {stats.rated.toLocaleString()} rated</p></div>
      <label className="stats-media"><span className="sr-only">Stats media</span><select className={input} aria-label="Stats media" value={format} onChange={e => changeFormat(e.target.value)}><option value="all">All media</option><option value="anime">Anime</option><option value="manga">Manga</option><option value="vn">Visual novels</option></select></label>
    </header>
    <nav aria-label="Analytics views" className="anilog-segments stats-nav">
      {views.map(([id, label, Icon]) => <button key={id} aria-pressed={tab === id} onClick={() => { if (tab !== id) setShowMissingRuntimes(false); setTab(id); }}><Icon size={16} aria-hidden="true" />{label}</button>)}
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
      <dl className="stats-metrics">
        {summaryMetrics.map(({ label, value, Icon }) => <div key={label} className="stats-metric">
          <dt><Icon size={16} aria-hidden="true" />{label}</dt>
          <dd>{typeof value === 'number' ? value.toLocaleString() : value}
            {label === 'Known time' && stats.runtimeTotal > 0 && <button onClick={() => { setShowMissingRuntimes(false); setTab('runtimes'); }} className="stats-link block min-h-8 text-left text-xs font-medium tracking-normal">{stats.runtimeKnown}/{stats.runtimeTotal} anime runtimes · Audit</button>}
          </dd>
        </div>)}
      </dl>
      {!timePending && (stats.missingAnimeTime > 0 || stats.missingVnTime > 0) && <p className="text-xs text-amber-200"><button className="min-h-8 underline underline-offset-4" onClick={() => { setShowMissingRuntimes(true); setTab('runtimes'); }}>{countLabel(stats.missingAnimeTime + stats.missingVnTime, 'title')} missing time data</button></p>}
    </>}
    {tab === 'runtimes' && <RuntimeAudit entries={filtered} times={stats.times} onSelect={onSelect} initialFilter={showMissingRuntimes ? 'missing' : 'all'} />}
    {tab === 'highlights' && <StatsHighlights entries={filtered} stats={stats} catalogue={catalogue} onSelect={onSelect} />}
    {tab === 'ratings' && <StatsRatings key={format} entries={filtered} onSelect={onSelect} />}
    {(tab === 'overview' || tab === 'franchises') && <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 items-center">
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-gray-400">Group by</span>
        <div className="anilog-segments stats-nav-small" role="group" aria-label="Group franchises by">{(['universe', 'franchise'] as const).map(value => <button key={value} aria-pressed={grouping === value} onClick={() => setGrouping(value)}>{value === 'universe' ? 'Universe' : 'Series'}</button>)}</div>
      </div>
      <div className="flex items-center gap-2 text-xs text-gray-400"><span role="status">{catalogueState.loading ? `Checking catalogue relationships · ${catalogueState.done}/${catalogueState.total}` : `${catalogueState.done}/${catalogueState.total} catalogue identities checked`}</span><button type="button" title="Check catalogue relationships" aria-label="Check catalogue relationships" disabled={catalogueState.loading || !catalogueState.total} onClick={retryCatalogue} className="anilog-control size-11 shrink-0 !p-0"><RotateCcw size={15} aria-hidden="true" /></button></div>
      {catalogueState.error && <p role="alert" className="basis-full text-xs text-amber-300">{catalogueState.error} Reviewed identities and cached relationships remain available.</p>}
    </div>}
    {tab === 'overview' && <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="stats-panel">
          <div className="stats-panel-heading"><h2>Rating distribution</h2><span>Median {stats.rated ? stats.median.toFixed(2) : '—'} · {stats.rated} rated</span></div>
          <div className="stats-score-chart" role="group" aria-label="Score distribution">
            {stats.buckets.map((items, i) => <button key={i} aria-label={`Scores above ${i} to ${i + 1}: ${countLabel(items.length, 'title')}`} aria-pressed={bucket === i}
              onClick={() => setBucket(bucket === i ? null : i)} className="stats-score-bin">
              <span className="stats-score-track" aria-hidden="true"><span className="stats-score-fill" style={{ height: `${items.length / maxBucket * 100}%` }} /><span className="stats-score-count">{items.length.toLocaleString()}</span></span>
              <span>{i + 1}</span>
            </button>)}
          </div>
          {bucket !== null && <div className="mt-3 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between text-xs text-gray-300"><span>Scores above {bucket} through {bucket + 1}</span><button className="grid size-10 place-items-center rounded-lg hover:bg-white/5" onClick={() => setBucket(null)} aria-label="Clear score filter"><X size={15} /></button></div>
            <div className="max-h-72 overflow-y-auto">{scoreEntries.length ? titleList(scoreEntries) : <p className="text-sm text-gray-400 py-4">No titles in this range.</p>}</div>
          </div>}
        </section>
        <section className="stats-panel">
          <div className="stats-panel-heading">
            <h2>Library mix</h2>
            <span>{(format === 'all' || format === 'anime') && countLabel(stats.episodes, 'episode')}{format === 'all' && ' · '}{(format === 'all' || format === 'manga') && countLabel(stats.chaptersRead, 'chapter')}</span>
          </div>
          <div className="stats-status-ribbon" aria-hidden="true">{Object.entries(stats.statuses).map(([status, count]) => count > 0 && <span key={status} data-status={status} style={{ flex: count }} />)}</div>
          <dl className="stats-status-grid">{Object.entries(stats.statuses).map(([status, count]) => <div key={status}>
            <dt><span className="stats-status-dot" data-status={status} />{status === 'watching' ? 'In progress' : status}</dt><dd>{count.toLocaleString()}</dd>
          </div>)}</dl>
        </section>
      </div>
      <section className="stats-panel">
        <div className="stats-panel-heading mb-3"><h2>Most time by {grouping === 'universe' ? 'universe' : 'series'}</h2><button onClick={() => { setQuery(''); setTab('franchises'); }} className="stats-link min-h-10 text-sm">All franchises</button></div>
        {timeGroups.length > 0 ? <div className="stats-time-grid">{timeGroups.map(g => <button type="button" key={g.id} onClick={() => { setQuery(g.name); setTab('franchises'); }} className="stats-time-tile" aria-label={`${g.name}, ${hours(g.minutes)}. View franchise`}>
          {cover(g.entries[0]) && <img src={cover(g.entries[0])} alt="" loading="lazy" decoding="async" />}
          <span className="stats-time-caption"><strong>{hours(g.minutes)}</strong><span>{g.name}</span></span>
        </button>)}</div> : <p className="text-sm text-gray-400">No known time for this selection.</p>}
      </section>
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
      {storageError && <p role="alert" className="text-amber-300 text-sm">{storageError}</p>}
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
          {g.franchises.length > 1 && <p className="text-xs text-gray-400 mb-3">{g.franchises.join(' · ')}</p>}
          {g.entries.map(e => { const time = stats.times[entryId(e)]; return <div key={entryId(e)} className="flex gap-1 sm:gap-2 items-center border-t border-white/10">
            <div className="flex-1 min-w-0">{titleList([e])}</div>
            <span title={time.basis} className={`text-xs whitespace-nowrap tabular-nums ${time.unknown ? 'text-amber-200/80' : 'text-gray-300'}`}>{time.unknown ? visualNovel(e) || mangaEntry(e) ? 'Not logged' : 'Unknown' : exactTime(time.minutes)}</span>
            {editableGroups && <button className="grid size-10 place-items-center rounded-lg text-gray-300 hover:bg-white/5 hover:text-white shrink-0" title="Edit franchise group" aria-label={`Edit group for ${e.title}`} onClick={event => { setEditorTrigger(event.currentTarget); setEditing(e); setGroupDraft(overrides[entryId(e)] || g.name); }}><Pencil size={15} /></button>}
          </div>; })}
          <details className="mt-3 text-xs text-gray-400"><summary className="cursor-pointer py-2">Grouping evidence</summary><div className="divide-y divide-white/5">{g.entries.map(e => { const membership = stats.memberships[entryId(e)]; return <div key={entryId(e)} className="py-3 space-y-1"><p className="text-gray-200">{e.title}</p><p>{membership.basis}{membership.creators.length ? ` · ${membership.creators.join(', ')}` : ''}</p>{membership.source && <a href={membership.source} target="_blank" rel="noreferrer" className="text-cyan-300 underline">Source</a>}</div>; })}</div></details>
        </div>
      </details>)}{!groups.length && <p className="text-gray-400 py-4">No matching franchises.</p>}
      <details className="stats-disclosure text-xs"><summary>How rankings work</summary><p className="px-4 pb-3 text-gray-300">Only saved library entries contribute to totals.{editableGroups ? ' Custom group edits stay in this browser.' : ''}</p></details>
    </section>}
    {tab === 'timeline' && <section className="stats-panel space-y-4">
      <div className="stats-panel-heading">
        <h2>Completion timeline</h2>
        <select aria-label="Completion year" value={year} onChange={e => setYear(e.target.value)} className={input}>
          <option value="all">All years</option>{yearRows.map(([value]) => <option key={value}>{value}</option>)}
        </select>
      </div>
      {yearRows.length > 0 && <div className="stats-year-grid">
        {yearRows.map(([value, row]) => <button key={value} onClick={() => setYear(year === value ? 'all' : value)} aria-pressed={year === value} className="stats-year">
          <span className="text-sm font-semibold">{value}</span>
          <span className="text-sm text-gray-300">{countLabel(row.entries.length, 'title')} · {hours(row.minutes)}</span>
          <span className="stats-progress" aria-hidden="true"><span style={{ width: `${row.entries.length / maxYear * 100}%` }} /></span>
        </button>)}
      </div>}
      {yearRows.length ? titleList(yearRows.filter(([value]) => year === 'all' || year === value).flatMap(([, row]) => row.entries)
        .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))), true)
        : <p className="text-sm text-gray-400 py-4">No completion dates recorded yet.</p>}
      <details className="stats-disclosure text-xs">
        <summary>Timeline coverage · {stats.undatedCompleted} undated</summary>
        <p className="px-4 pb-3 text-gray-300">{countLabel(stats.undatedCompleted, 'completed listing')} without a valid finish date. Each year groups titles by their saved completion date and shows the total time invested in those titles.</p>
      </details>
    </section>}
    {tab === 'lab' && <section className="stats-panel space-y-5">
      <div className="stats-panel-heading"><h2>Time Lab</h2><span>Anime queue estimate</span></div>
      {format === 'vn' || format === 'manga' ? <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-white/10 px-4 py-3">
        <p role="status" className="flex-1 text-sm text-gray-300">Queue estimates use anime episode runtimes and progress.</p>
        <button type="button" onClick={() => changeFormat('anime')} className="stats-link min-h-10 text-sm">View anime queue</button>
      </div> : backlog && <>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="stats-metric space-y-4">
            <label className="block text-sm">Queue<select aria-label="Time Lab queue" className={`${input} block w-full mt-2`} value={scope} onChange={e => setScope(e.target.value)}><option value="active">Watching + paused anime</option><option value="all">Watching + paused + planned anime</option></select></label>
            <label className="block text-sm">Daily budget <strong className="stats-link float-right tabular-nums">{daily} min</strong>
              <input aria-label="Daily minutes" type="range" min="15" max="180" step="15" value={daily} onChange={e => setDaily(Number(e.target.value))} className="block h-9 w-full" />
            </label>
          </div>
          <div className="stats-metric">
            <p className="text-sm text-gray-300">Remaining known anime queue</p>
            {backlog.minutes > 0 ? <dl className="mt-3 grid grid-cols-2 gap-3">
              <div><dt>Remaining time</dt><dd>{hours(backlog.minutes)}</dd></div>
              <div><dt>Days at this pace</dt><dd>{Math.ceil(backlog.minutes / daily).toLocaleString()}</dd></div>
            </dl> : <p role="status" className="mt-3 text-sm text-gray-300">{backlog.unknown ? 'Remaining time is unavailable for this queue.' : 'No known episodes remaining in this queue.'}</p>}
            {backlog.unknown > 0 && <p className="text-xs text-amber-200 mt-3">{countLabel(backlog.unknown, 'title')} missing runtime or episode totals</p>}
          </div>
        </div>
        <details className="stats-disclosure text-xs"><summary>What the queue estimate includes</summary><p className="px-4 pb-3 text-gray-300">Estimates use known catalogue runtimes, with saved duration as a fallback. Titles with unknown runtimes or episode totals, future unaired episodes, and any future additions are excluded. Visual novel playtime and manga chapters are tracked separately from this forecast.</p></details>
      </>}
      {stats.minutes > 0 && <div>
        <h3 className="font-medium text-sm mb-3">Time invested</h3>
        <dl className="stats-metrics">
          <div className="stats-metric"><dt>Known time</dt><dd>{hours(stats.minutes)}</dd></div>
          <div className="stats-metric"><dt>Full eight-hour days</dt><dd>{Math.floor(stats.minutes / 480).toLocaleString()}</dd></div>
          <div className="stats-metric"><dt>Days at {daily} min/day</dt><dd>{Math.ceil(stats.minutes / daily).toLocaleString()}</dd></div>
        </dl>
      </div>}
    </section>}
    {!filtered.length && <p className="py-4 text-sm text-gray-400">No listings for this media filter yet.</p>}
    <details className="stats-disclosure text-xs text-gray-300"><summary>Counting & estimates</summary><div className="space-y-3 px-4 pb-4 leading-relaxed max-w-3xl">
      <p>Completed anime counts each distinct anime marked Completed. Verified AniList and Kitsu records for the same release count once. Separately catalogued seasons, films, and specials each count as a title. Manga and visual novels have their own counters. Library mix and Timeline show saved entries.</p>
      {stats.completedAnimeListings !== stats.completedAnime && <p>{stats.completedAnimeListings.toLocaleString()} completed anime entries correspond to {countLabel(stats.completedAnime, 'distinct anime title')} after matching catalogue IDs.</p>}
      <p>Grouping uses AniList source, adaptation, sequel and spin-off relationships, official VNDB relations, exact provider mappings, and reviewed franchise aliases. Universe view includes larger umbrellas such as TYPE-MOON; Series view separates Fate, Tsukihime and its other branches. Anime and visual novels can belong to the same group. External catalogue entries are relationship context only and never add untracked titles or time.</p>
      <p>Original creators and VN developers provide supporting evidence. A shared director, animation studio, composer, character cameo or generic OTHER relationship never automatically merges franchises. Unconfirmed title fallbacks remain explicitly identified under Grouping evidence; catalogue coverage is not a guarantee of perfect taxonomy. {editableGroups ? 'Custom grouping overrides stay in this browser and do not alter the saved library.' : 'This public view does not apply a visitor’s personal grouping overrides.'}</p>
      <p>The old title-based counter would group your completed anime into {stats.legacyCompletedGroups} series. This figure is shown for comparison.</p>
      <p>Anime time uses each listing’s catalogue runtime and episode count, with saved duration metadata only when the catalogue is missing a runtime. Completed finished listings count their full episode total; in-progress listings count recorded episodes only. Airing shows never add future unaired episodes. Series use the catalogue’s general per-episode duration, so unusual-length episodes, skipped credits, and unlogged rewatches can differ from actual viewing time. There is no universal 24-minute assumption. {repeats ? 'Logged repeat counts add full known finished anime episode totals.' : 'Rewatches are excluded unless enabled above.'} The Runtime audit shows the calculation and source for each listing.</p>
      <p>Visual-novel time uses logged playtime only, never reading percentage or guessed length. {stats.missingVnTime} non-planned novels have no logged hours. Ratings exclude zero, invalid and out-of-range values; decimal scores stay exact. Histogram bins are (0,1], (1,2], and so on.</p>
    </div></details>
    {editing && <FranchiseEditor returnFocus={editorTrigger} onDismiss={() => setEditing(null)}>
      <form onSubmit={e => { e.preventDefault(); saveGroup(); }} className="p-5 space-y-4">
        <div className="flex justify-between gap-3"><h2 className="font-semibold">Franchise group</h2><button type="button" onClick={() => setEditing(null)} aria-label="Close group editor"><X size={18} /></button></div>
        <p className="text-sm text-gray-400 break-words">{editing.title}</p>
        <input autoFocus required maxLength={120} aria-label="Franchise name" list="franchise-names" value={groupDraft} onChange={e => setGroupDraft(e.target.value)} className={`${input} w-full`} />
        <datalist id="franchise-names">{[...new Set(stats.groups.map(g => g.name))].map(name => <option key={name} value={name} />)}</datalist>
        <div className="flex justify-between gap-3"><button type="button" onClick={() => saveGroup(true)} className={`${button} flex gap-2 items-center text-gray-400`}><RotateCcw size={15} />Reset</button><button type="submit" className={`${button} bg-cyan-300 text-black flex gap-2 items-center`}><Check size={15} />Save group</button></div>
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
