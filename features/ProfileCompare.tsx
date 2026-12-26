import React, { useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, Scale, Star } from 'lucide-react';
import type { sharedUniverses } from '../services/analytics';
import { gameTime, scoreAgreement, profileMediaType, profileProgress, profileStatus, type compareProfileLibraries } from '../services/profile';

type Comparison = ReturnType<typeof compareProfileLibraries>;
type CompareEntry = Comparison['titles'][number]['theirs'];
const scoreLabel = (score: number | null) => score === null ? 'Unrated' : `${score.toLocaleString(undefined, { maximumFractionDigits: 2 })}/10`;
const mediaLabel = { anime: 'Anime', manga: 'Manga', vn: 'Visual novel', game: 'Game' };

function LibraryScore({ name, entry, score }: { name: string; entry: CompareEntry; score: number | null }) {
  const status = profileStatus(entry.status);
  const kind = profileMediaType(entry);
  const label = status === 'watching' ? kind === 'game' ? 'playing' : kind === 'anime' ? status : 'reading' : status;
  return <div className="min-w-0 rounded-lg bg-white/5 p-2.5">
    <dt className="truncate text-xs text-gray-300" title={name}>{name}</dt>
    <dd className="mt-0.5 text-sm font-semibold text-white tabular-nums">{scoreLabel(score)}</dd>
    <dd className="mt-1 text-xs text-gray-300"><span className="capitalize">{label}</span>{label !== 'planned' && ` · ${profileProgress(entry)}`}</dd>
  </div>;
}

export function ProfileCompare({ investments=[], comparison, friendName, onSelect, checking, retryMatching, gamesUnavailable }: {
  comparison: Comparison;
  investments?:ReturnType<typeof sharedUniverses>;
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
  const [focus,setFocus] = useState('all');
  const [search,setSearch] = useState('');
  const [ratedOnly, setRatedOnly] = useState(false);
  const [sort, setSort] = useState('title');
  const [limit, setLimit] = useState(24);
  const agreement=scoreAgreement(mean,gaps.length);
  const common=useMemo(()=>{
    const sum=(values:Record<string,number>)=>media==='all'?Object.values(values).reduce((a,b)=>a+b,0):values[media] || 0;
    return investments.map(row=>({...row,you:sum(row.mine),friend:sum(row.theirs)}))
      .filter(row=>row.you>0 && row.friend>0).sort((a,b)=>b.you+b.friend-a.you-a.friend);
  },[investments,media]);
  const active = (e: CompareEntry) => ['watching','playing','replaying'].includes(profileStatus(e.status));
  const planned = (e: CompareEntry) => profileStatus(e.status)==='planned';
  const shelves = useMemo(()=>({
    all: pool,
    favorites: pool.filter(p=>p.myScore>=8 && p.theirScore>=8),
    split: pool.filter(p=>p.gap>=2),
    together: pool.filter(p=>active(p.mine) && active(p.theirs)),
    backlog: pool.filter(p=>planned(p.mine) && planned(p.theirs)),
    next: pool.filter(p=>(planned(p.mine) && !planned(p.theirs) && p.theirScore>=8) || (planned(p.theirs) && !planned(p.mine) && p.myScore>=8)),
  }),[pool]);
  const query = search.trim().toLocaleLowerCase();
  const matches = (item:CompareEntry)=>String(item.title || '').toLocaleLowerCase().includes(query);
  const plannedPicks=pool.filter(p=>planned(p.mine) && !p.mine.startedAt && !p.mine.completedAt && !p.myScore && p.theirScore>=8 &&
    !Number(p.mine.watchedEpisodes) && !Number(p.mine.playtimeMinutes) && !Number(p.mine.vnPlaytimeHours) && !Number(p.mine.readingTimeHours));
  const onList=new Set(plannedPicks.map(p=>p.theirs));
  const picks = [...comparison.picks.filter(e=>media==='all'||profileMediaType(e)===media),...onList]
    .sort((a,b)=>Number(b.score)-Number(a.score));
  const suggestions = picks.filter(matches);
  const rows = (focus==='picks'?[]:shelves[focus]).filter(pair => (!ratedOnly || pair.gap !== null) && (matches(pair.mine)||matches(pair.theirs))).sort((a, b) => {
    const byName = () => String(a.theirs.title).localeCompare(String(b.theirs.title)) || a.key.localeCompare(b.key);
    if (sort==='mutual') return Math.min(b.myScore,b.theirScore)-Math.min(a.myScore,a.theirScore) ||
      (b.myScore+b.theirScore)-(a.myScore+a.theirScore) || byName();
    if (sort === 'title' || (a.gap === null && b.gap === null)) return byName();
    if (a.gap === null) return 1;
    if (b.gap === null) return -1;
    return (sort === 'closest' ? a.gap - b.gap : b.gap - a.gap) || byName();
  });
  const metrics = [
    { label: 'Shared titles', value: pool.length.toLocaleString(), Icon: BookOpen },
    { label: 'Rated by both', value: gaps.length.toLocaleString(), Icon: Star },
    { label: 'Average score gap', value: mean === null ? '—' : mean.toLocaleString(undefined, { maximumFractionDigits: 2 }), Icon: Scale },
  ];
  return <section aria-label="Library comparison" className="anilog-stats space-y-4">
    <div className="anilog-segments" role="group" aria-label="Compare media type">
      {[['all', 'All'], ['anime', 'Anime'], ['manga', 'Manga'], ['vn', 'Visual novels'], ['game', 'Games']].map(([id, label]) =>
        <button key={id} type="button" aria-pressed={media === id} onClick={() => { setMedia(id); setLimit(24); setFocus("all"); setRatedOnly(false); setSearch(""); }}>{label}</button>)}
    </div>
    <dl className="stats-metrics">{metrics.map(({ label, value, Icon }) => <div key={label} className="stats-metric">
      <dt><Icon size={15} aria-hidden="true" />{label}</dt><dd>{value}</dd>
    </div>)}</dl>
    <section className="stats-panel social-compare space-y-3">
      <div className="stats-panel-heading"><h2>Taste compatibility</h2>
        <span>{gaps.length<5?'Small sample':gaps.length<20?'Growing sample':'Broad sample'} · {gaps.length} pairs</span>
      </div>
      {agreement!==null ? <div className="compat-score"><strong>{agreement}%</strong>
        <div className="stats-progress"><span style={{width:agreement+'%'}}/></div></div>
        : <p>Compatibility appears after both of you rate at least 3 shared titles.</p>}
      <details><summary className="cursor-pointer py-2">How compatibility works</summary>
        <p>Each point between two ratings takes 10 points off a 100-point match. We average those matches with five neutral 50-point scores so small samples have less influence. The average score gap above uses only real ratings.</p>
      </details>
      <div className="compare-lenses" role="group" aria-label="Compare collections">
        {[['all','All shared'],['favorites','Mutual favorites · 8+'],['split','Biggest gaps · 2+'],['together','In progress together'],
          ['backlog','Both planned'],['next','One planned, one loved'],['picks','You might like']].map(([id,label])=>
          <button key={id} aria-pressed={focus===id} onClick={()=>{setFocus(id);setSort(id==='split'?'gap':id==='favorites'?'mutual':'title');setRatedOnly(false);setLimit(24);setSearch('');}}>
            {label}<b>{id==='picks'?picks.length:shelves[id].length}</b>
          </button>)}
      </div>
    </section>
    {common.length>0 && <details className="stats-panel">
      <summary className="cursor-pointer font-semibold">Time in shared universes · {common.length}</summary>
      <p className="my-3 text-xs text-gray-300">Known time across each library, including different titles in the same universe. Sorted by combined time.</p>
      <div className="max-h-80 overflow-y-auto divide-y divide-white/10">{common.map(row=>{
        const max=Math.max(row.you,row.friend);
        return <div className="space-y-2 py-3" key={row.id}>
          <h3 className="break-words font-semibold">{row.name}{row.partial && <small className="text-gray-400"> · Partial time</small>}</h3>
          {[[row.you,'You'],[row.friend,friendName]].map(([minutes,name],i)=><div key={i} className="grid grid-cols-[minmax(0,1fr)_2fr_auto] gap-3 items-center text-xs">
            <span className="truncate" title={String(name)}>{name}</span><div className="stats-progress"><span style={{width:100*Number(minutes)/max+'%',opacity:i ? 0.6 : 1}}/></div>
            <span className="tabular-nums">{gameTime(Number(minutes))}</span>
          </div>)}
        </div>;
      })}</div>
    </details>}
    {checking && <p role="status" className="text-sm text-gray-300">Checking catalogue links for older entries…</p>}
    {retryMatching && <p className="text-sm text-gray-300">Showing matches from available IDs. <button type="button" onClick={retryMatching} className="stats-link underline">Retry title matching</button></p>}
    {media === 'game' && gamesUnavailable && <p className="stats-panel text-sm text-gray-300">Shared games are unavailable.</p>}
    {!comparison.titles.length && !checking && !(media === 'game' && gamesUnavailable) && <p className="stats-panel text-sm text-gray-300">No matching titles in both libraries yet.</p>}
    {(pool.length>0 || picks.length>0) && <input className="anilog-control w-full" type="search" aria-label="Search comparison" placeholder="Search this collection" value={search} onChange={e=>{setSearch(e.target.value);setLimit(24);}}/>}
    {focus==='picks' ? <section className="stats-panel social-compare space-y-3">
      <h2>From {friendName}’s library</h2>
      <p>Rated 8+ by them and either unstarted on your planned list or absent from your visible library. Older listings may have different IDs.</p>
      {suggestions.slice(0,limit).map(item=><button className="stats-title-row" key={item.kitsuId || item.id} onClick={()=>onSelect(item)}>
        {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" className="w-9 h-12 rounded object-cover"/>}
        <span className="flex-1 min-w-0">{item.title}<small className="block text-gray-400">{mediaLabel[profileMediaType(item)]}{onList.has(item) && ' · On your planned list'}</small></span>
        <b>{scoreLabel(Number(item.score))}</b><ArrowUpRight size={16}/>
      </button>)}
      {!suggestions.length && <p>No matching suggestions.</p>}
      {suggestions.length>limit && <button className="anilog-control" onClick={()=>setLimit(limit+24)}>Show more</button>}
    </section> : comparison.titles.length > 0 && <div className="stats-panel space-y-4">
      <div className="stats-panel-heading"><h2>Shared library</h2><span>{rows.length.toLocaleString()} {rows.length === 1 ? 'title' : 'titles'}</span></div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={ratedOnly} onChange={event => { setRatedOnly(event.target.checked); setLimit(24); }} />Only titles both rated</label>
        <select aria-label="Sort shared titles" value={sort} onChange={event => { setSort(event.target.value); setLimit(24); }} className="anilog-control">
          <option value="title">Title A–Z</option>{focus==='favorites' && <option value="mutual">Highest shared scores</option>}<option value="closest">Closest scores</option><option value="gap">Biggest score gap</option>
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
      </article>)}</div> : <p className="text-sm text-gray-300">{pool.length ? 'No titles match these filters.' : 'No shared titles for this media type yet.'}</p>}
      {rows.length > limit && <button type="button" className="anilog-control" onClick={() => setLimit(value => value + 24)}>Show more shared titles</button>}
    </div>}
  </section>;
}
