import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Star } from 'lucide-react';
import { type analyze, entryId, statusOf, validCompletionDate, type LibraryEntry } from '../services/analytics';
import { consistentGroups, type scorePatterns, insightMedia, insightScore, ratingBreakdown } from '../services/stats-insights';

type Props = { entries: LibraryEntry[]; onSelect: (entry: LibraryEntry) => void };

function InsightTitle({ entry, detail, onSelect }: Pick<Props, 'onSelect'> & { entry: LibraryEntry; detail: React.ReactNode }) {
  const poster = entry.imageUrl || entry.attributes?.posterImage?.small;
  return <button type="button" onClick={() => onSelect(entry)} className="stats-title-row group">
    {poster && <img src={poster} alt="" loading="lazy" decoding="async" className="h-12 w-9 shrink-0 rounded object-cover" />}
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{entry.title}</span>
      <span className="block text-xs leading-relaxed text-gray-300">{detail}</span>
    </span>
    <ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-gray-400 group-hover:text-white" />
  </button>;
}

const shelves = [
  { key: 'outliers', title: 'Furthest from average', include: (entry:LibraryEntry)=>insightScore(entry)>0 },
  { key: 'top', title: 'Highest rated', include: (entry: LibraryEntry) => insightScore(entry) > 0 },
  { key: 'unrated', title: 'Unrated finishes', include: (entry: LibraryEntry) => statusOf(entry) === 'completed' && !insightScore(entry) },
  { key: 'paused', title: 'Rated pauses', include: (entry: LibraryEntry) => statusOf(entry) === 'paused' && insightScore(entry) > 0 },
] as const;

type Group=ReturnType<typeof analyze>['groups'][number];
export function StatsRatings({ entries, onSelect, scores, groups, explore }: Props & {
  scores:ReturnType<typeof scorePatterns>; groups:Group[]; explore:(group:Group)=>void;
}) {
  const consistent=useMemo(()=>consistentGroups(groups),[groups]);
  const [year,setYear]=useState('');
  const deviation=(e:LibraryEntry)=>insightScore(e)-scores.mean;
  const [shelf, setShelf] = useState<(typeof shelves)[number]['key']>('top');
  const [limit, setLimit] = useState(12);
  const overview = useMemo(() => ratingBreakdown(entries), [entries]);
  const list = useMemo(() => entries.filter(entry=>year ? statusOf(entry)==='completed' && validCompletionDate(entry.completedAt) && entry.completedAt.slice(0,4)===year && insightScore(entry)>0 :
      shelves.find(option => option.key === shelf).include(entry))
    .sort((a, b) => (!year && shelf==='outliers' ? Math.abs(insightScore(b)-scores.mean)-Math.abs(insightScore(a)-scores.mean) : 0) || insightScore(b) - insightScore(a) || String(a.title || '').localeCompare(String(b.title || ''))), [entries, shelf, scores.mean, year]);
  return <div className="space-y-4">
    <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2 className="flex items-center gap-2"><Star size={16} aria-hidden="true" /> Scores by format</h2></div>
      {overview.length ? <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{overview.map(row => <div key={row.media} className="rounded-xl border border-white/10 bg-white/5 p-4">
        <dt className="text-sm text-gray-300">{row.media}</dt>
        <dd className="mt-1 text-2xl font-semibold tabular-nums">{row.mean !== null ? `${row.mean.toFixed(2)}/10` : '—'}</dd>
        {overview.length>1 && row.mean!==null && <dd className="text-xs text-gray-300">{row.mean>=scores.mean?'+':''}{(row.mean-scores.mean).toFixed(2)} vs overall mean</dd>}
        <dd className="mt-1 text-xs text-gray-300">{row.rated} rated · {row.unratedCompleted} of {row.completed} finishes unrated</dd>
      </div>)}</dl> : <p className="text-sm text-gray-400">Scores will appear as you rate titles in your library.</p>}
    </section>
    {consistent.length>0 && <section className="stats-panel space-y-2">
      <div className="stats-panel-heading"><h2>Consistent favorites</h2><span>3+ ratings, all 8 or higher</span></div>
      {consistent.slice(0,5).map(({group,mean})=><button key={group.id} className="stats-title-row" onClick={()=>explore(group)}>
        <span className="flex-1 min-w-0 break-words">{group.name}</span><small>{group.scores.length} rated</small><b>{mean.toFixed(2)}</b><ArrowUpRight size={14}/>
      </button>)}
    </section>}
    {scores.trend.length>0 && <section className="stats-panel space-y-2">
      <div className="stats-panel-heading"><h2>Ratings by completion year</h2><span>Current scores · dated finishes only</span></div>
      <div className="max-h-56 overflow-y-auto">{scores.trend.map(row=><button key={row.year}
        className="stats-title-row tabular-nums aria-pressed:bg-white/10" aria-pressed={year===row.year}
        onClick={()=>{setYear(year===row.year?'':row.year);setLimit(12);}}>
        <b>{row.year}</b><div className="stats-progress flex-1"><span style={{width:row.mean*10+'%'}}/></div>
        <span className="text-xs text-gray-300">{row.count} rated</span><b>{row.mean.toFixed(2)}</b>
      </button>)}</div>
    </section>}
    <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2>Rating shelf{year && ' · '+year}</h2><span>{list.length.toLocaleString()} titles</span></div>
      <div className="anilog-segments stats-nav-small" role="group" aria-label="Rating shelf">{shelves.map(option => <button type="button" key={option.key}
        aria-pressed={!year && shelf === option.key} onClick={() => { setYear(''); setShelf(option.key); setLimit(12); }}>{option.title}</button>)}</div>
      {list.length ? <div className="divide-y divide-white/10">{list.slice(0, limit).map(entry => <InsightTitle key={entryId(entry)} entry={entry} onSelect={onSelect}
        detail={`${insightMedia(entry)} · ${insightScore(entry) ? `${insightScore(entry)}/10` : 'Unrated'}${!year && shelf==='outliers' ? ' · '+(deviation(entry)>=0?'+':'')+deviation(entry).toFixed(2)+' vs mean '+scores.mean.toFixed(2) : ''}`} />)}</div>
        : <p className="py-3 text-sm text-gray-400">No titles match this shelf.</p>}
      {list.length > limit && <button type="button" className="anilog-control" onClick={() => setLimit(value => value + 12)}>Show more titles</button>}
    </section>
  </div>;
}
