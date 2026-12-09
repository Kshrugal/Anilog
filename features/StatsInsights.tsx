import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CalendarDays, Clock3, Flag, Star } from 'lucide-react';
import { entryId, exactTime, statusOf, type analyze, type LibraryEntry } from '../services/analytics';
import { insightMedia, insightScore, libraryHighlights, ratingBreakdown } from '../services/stats-insights';
import type { Catalogue } from '../services/franchises';

const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const finishLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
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

export function StatsHighlights({ entries, stats, catalogue, onSelect }: Props & { stats: ReturnType<typeof analyze>; catalogue: Catalogue }) {
  const highlights = useMemo(() => libraryHighlights(entries, stats, catalogue), [entries, stats, catalogue]);
  const { busiest, dated, milestones, nearFinish, skipped } = highlights;
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className="stats-panel space-y-4">
      <div className="stats-panel-heading"><h2 className="flex items-center gap-2"><Flag size={16} aria-hidden="true" /> Completion milestones</h2><span>{dated.toLocaleString()} with dates</span></div>
      {busiest ? <>
        <div className="rounded-xl border border-white/10 bg-white/5 p-4">
          <p className="flex items-center gap-2 text-xs text-gray-300"><CalendarDays size={14} aria-hidden="true" /> Busiest month</p>
          <p className="mt-1 text-xl font-semibold">{monthLabel.format(new Date(`${busiest[0]}-01T00:00:00Z`))}</p>
          <p className="text-sm text-gray-300">{busiest[1]} {busiest[1] === 1 ? 'completion' : 'completions'}</p>
        </div>
        <div className="divide-y divide-white/10">{milestones.map(({ count, entry }) => <InsightTitle key={count} entry={entry} onSelect={onSelect}
          detail={`Dated completion #${count} · ${finishLabel.format(new Date(`${entry.completedAt}T00:00:00Z`))}`} />)}</div>
        {stats.undatedCompleted > 0 && <p className="text-xs text-gray-400">{stats.undatedCompleted} completed without a finish date.</p>}
      </> : <p className="text-sm text-gray-400">Add finish dates to completed titles to see your milestones.</p>}
      {skipped > 0 && <p className="border-t border-white/10 pt-3 text-sm text-gray-300">{skipped.toLocaleString()} skipped filler {skipped === 1 ? 'episode' : 'episodes'} excluded from your watch time.</p>}
    </section>
    <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2 className="flex items-center gap-2"><Clock3 size={16} aria-hidden="true" /> Close to finishing</h2></div>
      {nearFinish.length ? <div className="divide-y divide-white/10">{nearFinish.map(({ entry, media, progress, total, fraction, minutes }) => <div key={entryId(entry)} className="pb-3">
        <InsightTitle entry={entry} onSelect={onSelect} detail={<>{media === 'Visual novels' ? `${progress}% read` : `${progress.toLocaleString()} / ${total.toLocaleString()} ${media === 'Anime' ? 'episodes reached' : 'chapters'}`}
          {minutes !== null && ` · ${exactTime(minutes)} estimated left`}{statusOf(entry) === 'paused' && ' · Paused'}</>} />
        <div className="stats-progress" aria-hidden="true"><span style={{ width: `${fraction * 100}%` }} /></div>
      </div>)}</div> : <p className="text-sm text-gray-400">In-progress or paused titles appear here at 60% completion when their total is known.</p>}
    </section>
  </div>;
}

const shelves = [
  { key: 'top', title: 'Highest rated', include: (entry: LibraryEntry) => insightScore(entry) > 0 },
  { key: 'unrated', title: 'Unrated finishes', include: (entry: LibraryEntry) => statusOf(entry) === 'completed' && !insightScore(entry) },
  { key: 'paused', title: 'Rated pauses', include: (entry: LibraryEntry) => statusOf(entry) === 'paused' && insightScore(entry) > 0 },
] as const;

export function StatsRatings({ entries, onSelect }: Props) {
  const [shelf, setShelf] = useState<(typeof shelves)[number]['key']>('top');
  const [limit, setLimit] = useState(12);
  const overview = useMemo(() => ratingBreakdown(entries), [entries]);
  const list = useMemo(() => entries.filter(shelves.find(option => option.key === shelf).include)
    .sort((a, b) => insightScore(b) - insightScore(a) || String(a.title || '').localeCompare(String(b.title || ''))), [entries, shelf]);
  return <div className="space-y-4">
    <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2 className="flex items-center gap-2"><Star size={16} aria-hidden="true" /> Scores by format</h2></div>
      {overview.length ? <dl className="grid gap-3 sm:grid-cols-3">{overview.map(row => <div key={row.media} className="rounded-xl border border-white/10 bg-white/5 p-4">
        <dt className="text-sm text-gray-300">{row.media}</dt>
        <dd className="mt-1 text-2xl font-semibold tabular-nums">{row.mean !== null ? `${row.mean.toFixed(2)}/10` : '—'}</dd>
        <dd className="mt-1 text-xs text-gray-300">{row.rated} rated · {row.unratedCompleted} of {row.completed} finishes unrated</dd>
      </div>)}</dl> : <p className="text-sm text-gray-400">Scores will appear as you rate titles in your library.</p>}
    </section>
    <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2>Rating shelf</h2><span>{list.length.toLocaleString()} titles</span></div>
      <div className="anilog-segments stats-nav-small" role="group" aria-label="Rating shelf">{shelves.map(option => <button type="button" key={option.key}
        aria-pressed={shelf === option.key} onClick={() => { setShelf(option.key); setLimit(12); }}>{option.title}</button>)}</div>
      {list.length ? <div className="divide-y divide-white/10">{list.slice(0, limit).map(entry => <InsightTitle key={entryId(entry)} entry={entry} onSelect={onSelect}
        detail={`${insightMedia(entry)} · ${insightScore(entry) ? `${insightScore(entry)}/10` : 'Unrated'}`} />)}</div>
        : <p className="py-3 text-sm text-gray-400">No titles match this shelf.</p>}
      {list.length > limit && <button type="button" className="anilog-control" onClick={() => setLimit(value => value + 12)}>Show more titles</button>}
    </section>
  </div>;
}
