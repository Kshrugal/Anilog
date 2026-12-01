import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarDays, ChevronDown, Compass, Pencil, RotateCcw, Search, Settings2, Star, X, Clock3, Layers3, Check, BookOpen, Tv, Sparkles } from 'lucide-react';
import { analyze, entryId, exactTime, finite, statusOf, visualNovel, mangaEntry, type LibraryEntry } from '../services/analytics';
import { useFranchiseCatalogue } from './useFranchiseCatalogue';
import { TastePanel } from './TastePanel';
import type { ReasonAccount } from './useCharacterReasons';
import type { ProfileIdentity } from '../services/profile-identity';

const hours = (minutes: number) => `${(minutes / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })}h`;
const button = 'px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const input = 'anilog-control';
const cover = (entry: LibraryEntry) => entry.imageUrl || entry.attributes?.posterImage?.small;
const views = [
  ['overview', 'Overview', BarChart3], ['franchises', 'Franchises', Layers3],
  ['timeline', 'Timeline', CalendarDays], ['insights', 'Library insights', Compass], ['taste', 'Taste', Sparkles],
] as const;
const formats = ['all', 'anime', 'manga', 'vn'];
const completionDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const countLabel = (count: number, unit: string) => `${count.toLocaleString()} ${unit}${count === 1 ? '' : 's'}`;

export function AnalyticsDashboard({ entries, userId, onSelect, showcases, reasonAccount, title = 'Your Stats', editableGroups = true }: { entries: LibraryEntry[]; userId: string; onSelect: (entry: LibraryEntry) => void; title?: string; editableGroups?: boolean; showcases?: ProfileIdentity['showcases']; reasonAccount?: ReasonAccount }) {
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
  const [metric, setMetric] = useState(format === 'manga' ? 'chapters' : 'time');
  const [query, setQuery] = useState('');
  const [insight, setInsight] = useState('rated');
  const [scorePreview, setScorePreview] = useState<number | null>(null);
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const [insightLimit, setInsightLimit] = useState(12);
  const spotlightId = React.useId();
  const [editing, setEditing] = useState<LibraryEntry | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [storageError, setStorageError] = useState('');
  const [overrides, setOverrides] = useState<Record<string, string>>(() => {
    if (!editableGroups) return {};
    try { const parsed = JSON.parse(localStorage.getItem(`anilog:franchises:${userId}`) || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'string')) as Record<string, string> : {}; } catch { return {}; }
  });
  const [editorTrigger, setEditorTrigger] = useState<HTMLButtonElement | null>(null);
  const [remember, setRemember] = useState(Boolean(savedPreferences));
  const [preferenceError, setPreferenceError] = useState(false);
  const [groupLimit, setGroupLimit] = useState(20);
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
    setYear('all');
    setScorePreview(null);
    setSpotlight(null);
    setInsightLimit(12);
    setGroupLimit(20);
    setMetric(current => next === 'manga' && current === 'time' ? 'chapters' : next !== 'all' && next !== 'manga' && current === 'chapters' ? 'time' : current);
  }
  const filtered = useMemo(() => entries.filter(e => format === 'all' || (format === 'manga' ? mangaEntry(e) : format === 'vn' ? visualNovel(e) : !visualNovel(e) && !mangaEntry(e))), [entries, format]);
  const stats = useMemo(() => analyze(filtered, overrides, repeats, { catalogue, grouping }), [filtered, overrides, repeats, catalogue, grouping]);
  const groups = useMemo(() => stats.groups.filter(g => `${g.name} ${g.entries.map(e => e.title).join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    .sort((a, b) => compareGroups(a, b, metric)), [stats.groups, query, metric]);
  const mangaMode = format === 'manga';
  const timePending = catalogueState.loading && stats.missingAnimeTime > 0;
  const scoreEntries = bucket === null ? [] : stats.buckets[bucket];
  const maxBucket = Math.max(1, ...stats.buckets.map(b => b.length));
  const activeBucket = scorePreview ?? bucket;
  const insights = useMemo(() => libraryInsights(filtered, stats.times), [filtered, stats.times]);
  const selectedInsight = insights.find(item => item.id === insight) ?? insights[0];
  function selectInsight(id: string) {
    setInsight(id);
    setInsightLimit(12);
    setTab('insights');
  }
  const yearRows = Object.entries(stats.years).sort((a, b) => b[0].localeCompare(a[0]));
  const maxYear = Math.max(1, ...yearRows.map(([, row]) => row.entries.length));
  const overviewMetric = mangaMode ? 'chapters' : 'time';
  const leaders = tab === 'overview' ? stats.groups.filter(group => rankValue(group, overviewMetric) > 0)
    .sort((a, b) => compareGroups(a, b, overviewMetric)).slice(0, 4) : [];
  const selectedUniverse = leaders.find(group => group.id === spotlight);
  const contribution = mangaMode ? 'chapters' : 'minutes';
  const spotlightTitles = selectedUniverse?.entries.filter(entry => stats.times[entryId(entry)][contribution] > 0)
    .sort((a, b) => stats.times[entryId(b)][contribution] - stats.times[entryId(a)][contribution]).slice(0, 5) ?? [];
  const openRanking = (name = '') => { setQuery(name); setGroupLimit(20); setMetric(overviewMetric); setTab('franchises'); };
  const summaryMetrics = [
    ...(format === 'all' || format === 'anime' ? [{ label: 'Completed anime', value: stats.completedAnime, Icon: Tv }] : []),
    ...(format === 'all' || format === 'manga' ? [{ label: 'Completed manga', value: stats.completedManga, Icon: BookOpen }] : []),
    ...(format === 'all' || format === 'vn' ? [{ label: 'Completed visual novels', value: stats.completedVns, Icon: BookOpen }] : []),
    ...(format === 'all' || mangaMode ? [{ label: 'Chapters read', value: stats.chaptersRead, Icon: Layers3 }] : []),
    ...(!mangaMode || stats.minutes ? [{ label: 'Known time', value: timePending ? 'Updating…' : hours(stats.minutes), Icon: Clock3 }] : []),
    { label: 'Mean score', value: stats.rated ? stats.mean.toFixed(2) : '—', Icon: Star },
  ];
  const saveGroup = (reset = false) => {
    const next = { ...overrides };
    if (reset) delete next[entryId(editing)]; else if (groupDraft.trim()) next[entryId(editing)] = groupDraft.trim().slice(0, 120); else return;
    setOverrides(next); setEditing(null);
    try { localStorage.setItem(`anilog:franchises:${userId}`, JSON.stringify(next)); setStorageError(''); } catch { setStorageError('Grouping changes are temporary because browser storage is unavailable.'); }
  };
  const titleList = (items: LibraryEntry[], view?: 'date' | 'progress' | 'contribution') => <div className="divide-y divide-white/10">
    {items.map(entry => {
      const score = Number(entry.score);
      const time = stats.times[entryId(entry)];
      const total = visualNovel(entry) ? 100 : mangaEntry(entry) ? time.chapterTotal : time.total;
      return <button key={entryId(entry)} onClick={() => onSelect(entry)} className="stats-title-row">
        {cover(entry) && <img src={cover(entry)} alt="" loading="lazy" decoding="async" className="w-9 h-12 rounded object-cover shrink-0" />}
        <span className="flex-1 min-w-0">
          <span className="block text-sm [overflow-wrap:anywhere]">{entry.title}</span>
          <span className="text-xs text-gray-400">
            {visualNovel(entry) ? 'Visual novel' : mangaEntry(entry) ? 'Manga' : 'Anime'} · {view === 'date'
              ? <time dateTime={entry.completedAt}>{completionDate.format(new Date(`${entry.completedAt}T00:00:00Z`))}</time>
              : statusOf(entry) === 'watching' ? (visualNovel(entry) || mangaEntry(entry) ? 'Reading' : 'Watching') : statusOf(entry)}
            {view === 'progress' ? ` · ${Math.floor(finite(entry.watchedEpisodes) / total * 100)}% complete` : view !== 'contribution' && mangaEntry(entry) && ` · ${countLabel(time.chapters, 'chapter')} read`}
          </span>
        </span>
        <span className="text-sm text-gray-300 shrink-0">{view === 'contribution' ? (mangaMode ? countLabel(time.chapters, 'chapter') : hours(time.minutes)) : score > 0 && score <= 10 ? `${score.toLocaleString(undefined, { maximumFractionDigits: 2 })}/10` : 'Unrated'}</span>
      </button>;
    })}
  </div>;
  return <div className="anilog-stats space-y-5 pb-12">
    <header className="flex flex-wrap justify-between gap-3 items-end">
      <div className="min-w-0"><h1 className="text-3xl font-bold [overflow-wrap:anywhere]">{title}</h1><p className="text-gray-400 text-sm mt-1">{countLabel(filtered.length, 'title')} · {stats.rated.toLocaleString()} rated</p></div>
      <label className="stats-media"><span className="sr-only">Stats media</span><select className={input} aria-label="Stats media" value={format} onChange={e => changeFormat(e.target.value)}><option value="all">All media</option><option value="anime">Anime</option><option value="manga">Manga</option><option value="vn">Visual novels</option></select></label>
    </header>
    <div className="stats-view-toolbar">
      <nav aria-label="Analytics views" className="anilog-segments stats-nav">
        {views.map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => { setScorePreview(null); setTab(id); }}><Icon size={16} aria-hidden="true" />{label}</button>)}
      </nav>
      <details className="stats-settings">
        <summary className="anilog-control"><Settings2 size={16} aria-hidden="true" /> View settings <ChevronDown size={14} aria-hidden="true" /></summary>
        <div className="anilog-glass stats-settings-panel">
          <label><input type="checkbox" checked={repeats} onChange={e => setRepeats(e.target.checked)} />Include logged anime rewatches</label>
          {editableGroups && <label><input type="checkbox" checked={remember} onChange={e => changeRemember(e.target.checked)} />Remember Stats preferences on this browser</label>}
          {editableGroups && preferenceError && <p className="py-2 text-xs text-amber-200" role="alert">Browser storage is unavailable.</p>}
        </div>
      </details>
    </div>
    {tab === 'overview' && <>
      <dl className="stats-metrics">
        {summaryMetrics.map(({ label, value, Icon }) => <div key={label} className="stats-metric">
          <dt><Icon size={16} aria-hidden="true" />{label}</dt>
          <dd>{typeof value === 'number' ? value.toLocaleString() : value}</dd>
        </div>)}
      </dl>
    </>}
    {(tab === 'overview' || tab === 'franchises') && <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 items-center">
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-gray-400">Group by</span>
        <div className="anilog-segments stats-nav-small" role="group" aria-label="Group franchises by">{(['universe', 'franchise'] as const).map(value => <button key={value} aria-pressed={grouping === value} onClick={() => { setGrouping(value); setGroupLimit(20); }}>{value === 'universe' ? 'Universe' : 'Series'}</button>)}</div>
      </div>
      <div className="flex items-center gap-2 text-xs text-gray-400"><span role="status">{catalogueState.loading ? `Checking catalogue relationships · ${catalogueState.done}/${catalogueState.total}` : `${catalogueState.done}/${catalogueState.total} catalogue identities checked`}</span><button type="button" title="Check catalogue relationships" aria-label="Check catalogue relationships" disabled={catalogueState.loading || !catalogueState.total} onClick={retryCatalogue} className="anilog-control size-11 shrink-0 !p-0"><RotateCcw size={15} aria-hidden="true" /></button></div>
      {catalogueState.error && <p role="alert" className="basis-full text-xs text-amber-300">{catalogueState.error} Reviewed identities and cached relationships remain available.</p>}
    </div>}
    {tab === 'overview' && <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="stats-panel">
          <div className="stats-panel-heading"><h2>Rating distribution</h2><span>Median {stats.rated ? stats.median.toFixed(2) : '—'} · {stats.rated} rated</span></div>
          <div className="stats-score-chart" role="group" aria-label="Score distribution" onPointerLeave={() => setScorePreview(null)}>
            {stats.buckets.map((items, i) => <button key={i} disabled={!items.length}
              aria-label={`Scores above ${i} to ${i + 1}: ${countLabel(items.length, 'title')}`} aria-pressed={bucket === i}
              onPointerEnter={event => { if (event.pointerType !== 'touch') setScorePreview(i); }}
              onFocus={() => setScorePreview(i)} onBlur={() => setScorePreview(null)}
              onClick={() => setBucket(bucket === i ? null : i)} className="stats-score-bin">
              <span className="stats-score-track" aria-hidden="true"><span className="stats-score-fill" style={{ height: `${items.length / maxBucket * 100}%` }} /><span className="stats-score-count">{items.length || '·'}</span></span>
              <span>{i + 1}</span>
            </button>)}
          </div>
          <p className="stats-score-readout" aria-live="polite">{activeBucket === null
            ? (stats.rated ? 'Select a score to explore its titles.' : 'Rate a title to start your distribution.')
            : `Above ${activeBucket} through ${activeBucket + 1} · ${countLabel(stats.buckets[activeBucket].length, 'title')} · ${Math.round(stats.buckets[activeBucket].length / Math.max(1, stats.rated) * 100)}% of ratings`}</p>
          {bucket !== null && <div className="mt-3 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between text-xs text-gray-300"><span>Scores above {bucket} through {bucket + 1}</span><button className="grid size-10 place-items-center rounded-lg hover:bg-white/5" onClick={() => { setBucket(null); setScorePreview(null); }} aria-label="Clear score filter"><X size={15} /></button></div>
            <div className="max-h-72 overflow-y-auto">{scoreEntries.length ? titleList(scoreEntries) : <p className="text-sm text-gray-400 py-4">No titles in this range.</p>}</div>
          </div>}
        </section>
        <section className="stats-panel">
          <div className="stats-panel-heading">
            <h2>Library mix</h2>
            {(format === 'all' || format === 'anime') && <span>{countLabel(stats.episodes, 'episode')} watched</span>}
          </div>
          <div className="stats-status-ribbon" aria-hidden="true">{Object.entries(stats.statuses).map(([status, count]) => count > 0 && <span key={status} data-status={status} style={{ flex: count }} />)}</div>
          <dl className="stats-status-grid">{Object.entries(stats.statuses).map(([status, count]) => <div key={status}>
            <dt><span className="stats-status-dot" data-status={status} />{status === 'watching' ? (format === 'all' ? 'In progress' : format === 'anime' ? 'Watching' : 'Reading') : status}</dt><dd>{count.toLocaleString()}</dd>
          </div>)}</dl>
        </section>
      </div>
      <section className="stats-panel">
        <div className="stats-panel-heading mb-3"><h2>{overviewMetric === 'chapters' ? 'Reading' : 'Most time'} by {grouping === 'universe' ? 'universe' : 'series'}</h2><button onClick={() => openRanking()} className="stats-link min-h-10 text-sm">All franchises</button></div>
        {leaders.length ? <div className="stats-time-grid">{leaders.map(group => {
          const posters = [...new Set(group.entries.map(cover).filter(Boolean))].slice(0, 3);
          const value = mangaMode ? countLabel(group.chapters, 'chapter') : hours(group.minutes);
          return <button type="button" key={group.id} onClick={() => setSpotlight(current => current === group.id ? null : group.id)} className="stats-time-tile"
            aria-label={`${group.name}, ${value}. Explore titles`} aria-expanded={selectedUniverse?.id === group.id} aria-controls={selectedUniverse?.id === group.id ? spotlightId : undefined}>
            <span className="stats-time-art" aria-hidden="true">{posters.map(poster => <img key={poster} src={poster} alt="" loading="lazy" decoding="async" />)}</span>
            <span className="stats-time-caption">
              <strong>{value}</strong>
              <span className="stats-time-name">{group.name}</span>
              <span className="stats-time-count">{countLabel(group.entries.length, 'title')}</span>
            </span>
          </button>;
        })}</div> : <p className="text-sm text-gray-400">{mangaMode ? 'No chapters logged for this selection.' : 'No known time for this selection.'}</p>}
        {selectedUniverse && <div id={spotlightId} className="anilog-panel-enter mt-4 border-t border-white/10 pt-3">
          <div className="stats-panel-heading"><h3 className="text-sm font-semibold">{selectedUniverse.name}</h3><button type="button" onClick={() => openRanking(selectedUniverse.name)} className="stats-link min-h-10 text-sm">View full group</button></div>
          {titleList(spotlightTitles, 'contribution')}
        </div>}
      </section>
      <section className="stats-panel">
        <div className="stats-panel-heading mb-3"><h2>Library highlights</h2><button type="button" onClick={() => setTab('insights')} className="stats-link min-h-10 text-sm">Explore library</button></div>
        <div className="stats-insight-grid">{insights.map(item => <button type="button" className="stats-insight-card" key={item.id} onClick={() => selectInsight(item.id)}>
          <span>{item.label}</span><strong>{item.entries.length.toLocaleString()}</strong><span className="stats-insight-hint">{item.entries[0]?.title || item.empty}</span>
        </button>)}</div>
      </section>
    </div>}
    {tab === 'insights' && <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2>Library insights</h2><span>{countLabel(selectedInsight.entries.length, 'title')}</span></div>
      <div className="anilog-segments" role="group" aria-label="Library highlights">
        {insights.map(item => <button type="button" key={item.id} aria-pressed={selectedInsight.id === item.id} onClick={() => selectInsight(item.id)}>{item.label}</button>)}
      </div>
      <p className="text-sm text-gray-400">{selectedInsight.description}</p>
      <div key={selectedInsight.id} className="anilog-panel-enter">
        {selectedInsight.entries.length > 0 ? titleList(selectedInsight.entries.slice(0, insightLimit), selectedInsight.id === 'finish' ? 'progress' : undefined) : <p className="py-5 text-sm text-gray-400">{selectedInsight.empty}</p>}
      </div>
      {selectedInsight.entries.length > insightLimit && <button type="button" className="anilog-control" onClick={() => setInsightLimit(limit => limit + 12)}>Show more titles</button>}
    </section>}
    {tab === 'taste' && <TastePanel entries={entries} format={format} catalogue={catalogue} checkingCatalogue={catalogueState.loading} showcases={showcases} reasonAccount={reasonAccount} onFormat={changeFormat} onSelect={onSelect} />}
    {tab === 'franchises' && <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2>Franchise rankings</h2><span>{grouping === 'universe' ? countLabel(groups.length, 'universe') : `${groups.length.toLocaleString()} series`}</span></div>
      <div className="stats-controls"><label className="anilog-search-field"><Search size={16} aria-hidden="true" /><input aria-label="Search franchises" placeholder="Search franchises or titles" className={input} value={query} onChange={e => { setQuery(e.target.value); setGroupLimit(20); }} /></label><select aria-label="Rank franchises by" value={metric} onChange={e => { setMetric(e.target.value); setGroupLimit(20); }} className={input}><option value="time">Time invested</option>{(format === 'all' || mangaMode) && <option value="chapters">Chapters read</option>}<option value="titles">Title count</option><option value="score">Mean score</option></select></div>
      {storageError && <p role="alert" className="text-amber-300 text-sm">{storageError}</p>}
      {groups.slice(0, groupLimit).map(g => {
        const onlyManga = g.entries.every(mangaEntry);
        return <details key={g.id} className="stats-franchise">
        <summary className="stats-franchise-heading">
          <ChevronDown size={15} className="stats-franchise-chevron shrink-0" aria-hidden="true" />
          <span className="stats-franchise-art" aria-hidden="true">{cover(g.entries[0]) && <img src={cover(g.entries[0])} alt="" loading="lazy" decoding="async" />}</span>
          <div className="flex-1 min-w-0"><span className="text-sm font-semibold [overflow-wrap:anywhere]">{g.name}</span>
            <p className="text-xs text-gray-300 mt-1">{countLabel(g.entries.length, 'listing')} · {g.completed.toLocaleString()} completed · {g.scores.length ? `${average(g.scores).toFixed(2)} mean` : 'Unrated'}</p>
            {g.franchises.length > 1 && <p className="text-xs stats-link mt-1">{g.franchises.length} connected series</p>}
          </div>
          <span className="stats-franchise-total text-sm font-semibold tabular-nums">
            {(metric === 'chapters' || onlyManga) ? countLabel(g.chapters, 'chapter') : (g.minutes || !g.unknownTimeCount ? hours(g.minutes) : 'Unlogged')}
            {metric !== 'chapters' && g.chapters > 0 && !onlyManga && <span className="block text-xs font-normal text-gray-300">{countLabel(g.chapters, 'chapter')}</span>}
            {metric === 'time' && onlyManga && g.minutes > 0 && <span className="block text-xs font-normal text-gray-300">{hours(g.minutes)}</span>}
            {g.unknownTimeCount > 0 && <span className="block text-[11px] font-normal text-amber-200 mt-1">{g.unknownTimeCount} missing time</span>}
          </span>
        </summary>
        <div className="px-2 sm:px-4 pb-3">
          {g.franchises.length > 1 && <p className="text-xs text-gray-400 mb-3">{g.franchises.join(' · ')}</p>}
          {g.entries.map(e => { const time = stats.times[entryId(e)]; return <div key={entryId(e)} className="flex gap-1 sm:gap-2 items-center border-t border-white/10">
            <div className="flex-1 min-w-0">{titleList([e])}</div>
            {(!mangaEntry(e) || time.minutes > 0) && <span title={time.basis} className={`text-xs whitespace-nowrap tabular-nums ${time.unknown ? 'text-amber-200/80' : 'text-gray-300'}`}>{time.unknown ? visualNovel(e) ? 'Not logged' : 'Unknown' : exactTime(time.minutes)}</span>}
            {editableGroups && <button className="grid size-10 place-items-center rounded-lg text-gray-300 hover:bg-white/5 hover:text-white shrink-0" title="Edit franchise group" aria-label={`Edit group for ${e.title}`} onClick={event => { setEditorTrigger(event.currentTarget); setEditing(e); setGroupDraft(overrides[entryId(e)] || g.name); }}><Pencil size={15} /></button>}
          </div>; })}
          <details className="mt-3 text-xs text-gray-400"><summary className="cursor-pointer py-2">Grouping evidence</summary><div className="divide-y divide-white/5">{g.entries.map(e => { const membership = stats.memberships[entryId(e)]; return <div key={entryId(e)} className="py-3 space-y-1"><p className="text-gray-200">{e.title}</p><p>{membership.basis}{membership.creators.length ? ` · ${membership.creators.join(', ')}` : ''}</p>{membership.source && <a href={membership.source} target="_blank" rel="noreferrer" className="text-cyan-300 underline">Source</a>}</div>; })}</div></details>
        </div>
        </details>;
      })}{!groups.length && <p className="text-gray-400 py-4">No matching franchises.</p>}
      {groups.length > groupLimit && <button type="button" className="anilog-control" onClick={() => setGroupLimit(limit => limit + 20)}>Show more groups</button>}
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
          <span className="grid gap-1"><span className="text-sm text-gray-300">{countLabel(row.entries.length, 'title')}{(row.minutes > 0 || (!mangaMode && !row.chapters)) && ` · ${hours(row.minutes)}`}</span>
          {(mangaMode || row.chapters > 0) && <span className="text-xs text-emerald-200">{countLabel(row.chapters, 'chapter')} read</span>}</span>
          <span className="stats-progress" aria-hidden="true"><span style={{ width: `${row.entries.length / maxYear * 100}%` }} /></span>
        </button>)}
      </div>}
      {yearRows.length ? titleList(yearRows.filter(([value]) => year === 'all' || year === value).flatMap(([, row]) => row.entries)
        .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))), 'date')
        : <p className="text-sm text-gray-400 py-4">No completion dates recorded yet.</p>}
      <details className="stats-disclosure text-xs">
        <summary>Timeline coverage · {stats.undatedCompleted} undated</summary>
        <p className="px-4 pb-3 text-gray-300">{countLabel(stats.undatedCompleted, 'completed listing')} without a valid finish date. Years are based on saved completion dates. Time and chapters reflect the full recorded progress on those titles.</p>
      </details>
    </section>}
    {!filtered.length && <p className="py-4 text-sm text-gray-400">No listings for this media filter yet.</p>}
    <details className="stats-disclosure text-xs text-gray-300"><summary>Counting & estimates</summary><div className="space-y-3 px-4 pb-4 leading-relaxed max-w-3xl">
      <p>Completed anime counts distinct releases. Verified duplicates count once, while separately catalogued seasons, films, and specials each count as a title.</p>
      <p>Universe and Series group related titles using catalogue relationships and saved groups. Only entries in the selected library contribute to the rankings.</p>
      <p>Anime hours use recorded progress and catalogue runtimes. Visual novel hours use logged playtime. Manga chapters come from saved progress. {repeats ? 'Known anime rewatches are included.' : 'The view settings can include logged anime rewatches.'}</p>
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
function libraryInsights(entries: LibraryEntry[], times: ReturnType<typeof analyze>['times']) {
  const score = (entry: LibraryEntry) => {
    const value = finite(entry.score);
    return value <= 10 ? value : 0;
  };
  const byScore = (a: LibraryEntry, b: LibraryEntry) => score(b) - score(a);
  const nearFinish = entries.flatMap(entry => {
    if (!['watching', 'paused'].includes(statusOf(entry))) return [];
    const time = times[entryId(entry)];
    if (!time || ('status' in time && ['RELEASING', 'NOT_YET_RELEASED', 'HIATUS', 'current', 'upcoming', 'unreleased'].includes(time.status))) return [];
    const total = visualNovel(entry) ? 100 : mangaEntry(entry) ? time.chapterTotal : time.total;
    const ratio = total > 0 ? finite(entry.watchedEpisodes) / total : 0;
    return ratio >= 0.75 && ratio < 1 ? [{ entry, ratio }] : [];
  }).sort((a, b) => b.ratio - a.ratio);
  return [
    { id: 'rated', label: 'Highest rated', description: 'Personal scores, highest first.', empty: 'No ratings yet', entries: entries.filter(entry => score(entry) > 0).sort(byScore) },
    { id: 'favorites', label: 'Favorites', description: 'Titles marked as favorites.', empty: 'No favorites yet', entries: entries.filter(entry => entry.favorite === true).sort(byScore) },
    { id: 'finish', label: 'Near the finish', description: 'In-progress and paused titles with at least 75% logged and a known finish.', empty: 'No titles close to finishing', entries: nearFinish.map(item => item.entry) },
    { id: 'unrated', label: 'Unrated completions', description: 'Completed titles that are still waiting for a score.', empty: 'Every completion has a score', entries: entries.filter(entry => statusOf(entry) === 'completed' && !score(entry)) },
  ];
}
type FranchiseGroup = ReturnType<typeof analyze>['groups'][number];
function compareGroups(a: FranchiseGroup, b: FranchiseGroup, metric: string) {
  return rankValue(b, metric) - rankValue(a, metric) || a.name.localeCompare(b.name);
}
function rankValue(group: FranchiseGroup, metric: string) {
  if (metric === 'titles') return group.entries.length;
  if (metric === 'score') return average(group.scores);
  if (metric === 'chapters') return group.chapters;
  return group.minutes;
}
function average(values: number[]) { return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0; }
