import React, { useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, Scale, Star } from 'lucide-react';
import { profileMediaType, profileProgress, profileStatus, type compareProfileLibraries } from '../services/profile';

type Comparison = ReturnType<typeof compareProfileLibraries>;
type CompareEntry = Comparison['titles'][number]['theirs'];
const scoreLabel = (score: number | null) => score === null ? 'Unrated' : `${score.toLocaleString(undefined, { maximumFractionDigits: 2 })}/10`;
const mediaLabel = { anime: 'Anime', manga: 'Manga', vn: 'Visual novel', game: 'Game' };

function LibraryScore({ name, entry, score }: { name: string; entry: CompareEntry; score: number | null }) {
  const status = profileStatus(entry.status);
  const label = status === 'watching' && profileMediaType(entry) !== 'anime' ? 'reading' : status;
  return <div className="min-w-0 rounded-lg bg-white/5 p-2.5">
    <dt className="truncate text-xs text-gray-300" title={name}>{name}</dt>
    <dd className="mt-0.5 text-sm font-semibold text-white tabular-nums">{scoreLabel(score)}</dd>
    <dd className="mt-1 text-xs text-gray-300"><span className="capitalize">{label}</span>{label !== 'planned' && ` · ${profileProgress(entry)}`}</dd>
  </div>;
}

export function ProfileCompare({ comparison, friendName, onSelect, checking, retryMatching, gamesUnavailable }: {
  comparison: Comparison;
  friendName: string;
  onSelect: (entry: CompareEntry) => void;
  checking: boolean;
  gamesUnavailable?: boolean;
  retryMatching?: () => void;
}) {
  const [media, setMedia] = useState('all');
  const pool = useMemo(() => comparison.titles.filter(pair => media === 'all' || profileMediaType(pair.theirs) === media), [comparison.titles, media]);
  const gaps = pool.flatMap(pair => pair.gap === null ? [] : [pair.gap]);
  const mean = gaps.length ? gaps.reduce((total, gap) => total + gap, 0) / gaps.length : null;
  const [ratedOnly, setRatedOnly] = useState(false);
  const [sort, setSort] = useState('title');
  const [limit, setLimit] = useState(24);
  const rows = useMemo(() => pool.filter(pair => !ratedOnly || pair.gap !== null).sort((a, b) => {
    const byName = () => String(a.theirs.title).localeCompare(String(b.theirs.title)) || a.key.localeCompare(b.key);
    if (sort === 'title' || (a.gap === null && b.gap === null)) return byName();
    if (a.gap === null) return 1;
    if (b.gap === null) return -1;
    return (sort === 'closest' ? a.gap - b.gap : b.gap - a.gap) || byName();
  }), [pool, ratedOnly, sort]);
  const metrics = [
    { label: 'Shared titles', value: pool.length.toLocaleString(), Icon: BookOpen },
    { label: 'Rated by both', value: gaps.length.toLocaleString(), Icon: Star },
    { label: 'Average score gap', value: mean === null ? '—' : mean.toLocaleString(undefined, { maximumFractionDigits: 2 }), Icon: Scale },
  ];
  return <section aria-label="Library comparison" className="anilog-stats space-y-4">
    <div className="anilog-segments" role="group" aria-label="Compare media type">
      {[['all', 'All'], ['anime', 'Anime'], ['manga', 'Manga'], ['vn', 'Visual novels'], ['game', 'Games']].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={media === id} onClick={() => { setMedia(id); setLimit(24); }}>{label}</button>)}
    </div>
    <dl className="stats-metrics">{metrics.map(({ label, value, Icon }) => <div key={label} className="stats-metric">
      <dt><Icon size={15} aria-hidden="true" />{label}</dt><dd>{value}</dd>
    </div>)}</dl>
    {checking && <p role="status" className="text-sm text-gray-300">Checking catalogue links for older entries…</p>}
    {retryMatching && <p className="text-sm text-gray-300">Showing matches from available IDs. <button type="button" onClick={retryMatching} className="stats-link underline">Retry title matching</button></p>}
    {media === 'game' && gamesUnavailable && <p className="stats-panel text-sm text-gray-300">Shared games are unavailable.</p>}
    {!comparison.titles.length && !checking && !(media === 'game' && gamesUnavailable) && <p className="stats-panel text-sm text-gray-300">No matching titles in both libraries yet.</p>}
    {comparison.titles.length > 0 && <div className="stats-panel space-y-4">
      <div className="stats-panel-heading"><h2>Shared library</h2><span>{rows.length.toLocaleString()} {rows.length === 1 ? 'title' : 'titles'}</span></div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={ratedOnly} onChange={event => { setRatedOnly(event.target.checked); setLimit(24); }} />Only titles both rated</label>
        <select aria-label="Sort shared titles" value={sort} onChange={event => { setSort(event.target.value); setLimit(24); }} className="anilog-control">
          <option value="title">Title A–Z</option><option value="closest">Closest scores</option><option value="gap">Biggest score gap</option>
        </select>
      </div>
      {rows.length ? <div className="grid gap-3 lg:grid-cols-2">{rows.slice(0, limit).map(({ key, mine, theirs, myScore, theirScore, gap }) => <article key={key} className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/[0.035] p-3">
        <button type="button" onClick={() => onSelect(theirs)} className="group flex min-h-11 w-full items-center gap-3 text-left">
          {theirs.imageUrl && <img src={theirs.imageUrl} alt="" loading="lazy" decoding="async" className="h-12 w-9 shrink-0 rounded object-cover" />}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white [overflow-wrap:anywhere] group-hover:underline">{theirs.title}</span>
            <span className="text-xs text-gray-300">{mediaLabel[profileMediaType(theirs)]}{gap !== null && ` · ${gap.toLocaleString(undefined, { maximumFractionDigits: 2 })} pt gap`}</span>
          </span><ArrowUpRight size={15} aria-hidden="true" className="shrink-0 text-gray-400" />
        </button>
        <dl className="grid grid-cols-2 gap-2"><LibraryScore name="You" entry={mine} score={myScore} /><LibraryScore name={friendName} entry={theirs} score={theirScore} /></dl>
      </article>)}</div> : <p className="text-sm text-gray-300">{pool.length ? 'You haven’t both rated any shared titles yet.' : 'No shared titles for this media type yet.'}</p>}
      {rows.length > limit && <button type="button" className="anilog-control" onClick={() => setLimit(value => value + 24)}>Show more shared titles</button>}
    </div>}
  </section>;
}
