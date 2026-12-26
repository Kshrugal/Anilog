import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, GitBranch, Pencil } from 'lucide-react';
import { entryId, exactTime, type LibraryEntry } from '../services/analytics';
import { franchiseHistory, timeOrigin, exploreGroup, finishYear, mapGroups, meanScore, poster, type Group, type Stats } from '../services/franchise-explorer';
import type { Catalogue } from '../services/franchises';
import './franchise.css';

const media = { anime:'Anime', manga:'Manga', vn:'Visual novels', game:'Games' };
const statuses = { watching:'In progress', paused:'Paused', planned:'Planned', completed:'Completed', dropped:'Dropped' };
const average = (group: Group) => group.scores.length ? meanScore(group.scores).toFixed(2) + '/10' : 'Unrated';
const duration = (group: Group) => !group.minutes && group.unknownTimeCount ? 'Unknown' : exactTime(group.minutes);
type MapRow = ReturnType<typeof mapGroups>[number];
type Open = (group: Group) => void;
const coverFor = (row: MapRow) => poster(row.entries.find(e => poster(e)) || {});
const valueLabel = (row: MapRow, metric: string) => metric === 'rating' ? row.value.toFixed(2) + '/10' :
  metric === 'completed' ? row.value + ' completed' : exactTime(row.value);

function Tiles({ rows, metric, open, depth = 0 }: { rows: MapRow[]; metric: string; open: Open; depth?: number }) {
  if (rows.length === 1) {
    const row = rows[0];
    return <button className="fx-tile" onClick={() => open(row.group)} title={row.group.name}>
      {coverFor(row) && <img alt="" src={coverFor(row)} loading="lazy" />}
      <span>{row.group.name}</span><strong>{valueLabel(row, metric)}</strong>
    </button>;
  }
  const weight = (part: MapRow[]) => part.reduce((sum, r) => sum + r.value, 0);
  // Balance the depth so even a single dominant universe leaves usable targets.
  const cut = Math.ceil(rows.length/2);
  return <div className="fx-split" style={{ flexDirection: depth % 2 ? 'column' : 'row' }}>
    {[rows.slice(0, cut), rows.slice(cut)].map(part => <div key={part[0].group.id} style={{ flex: weight(part), minWidth: depth===0 ? '32%' : undefined, minHeight: depth===1 ? '28%' : undefined }}>
      <Tiles rows={part} metric={metric} open={open} depth={depth+1}/>
    </div>)}
  </div>;
}

export function FranchiseMap({ groups, times, open }: { groups: Group[]; times: Stats['times']; open: Open }) {
  const [metric, setMetric] = useState('time');
  const [year, setYear] = useState('');
  const years = useMemo(() => [...new Set(groups.flatMap(g => g.entries.map(finishYear)).filter(Boolean))].sort().reverse(), [groups]);
  const selected = years.includes(year) ? year : '';
  const rows = useMemo(() => mapGroups(groups, times, selected, metric).slice(0, 8), [groups, times, selected, metric]);
  return <section className="fx-map space-y-3">
    <div className="fx-toolbar">
      <select className="anilog-control" aria-label="Size map by" value={metric} onChange={e=>setMetric(e.target.value)}>
        <option value="time">Time invested</option><option value="rating">Mean score</option><option value="completed">Completions</option>
      </select>
      <select className="anilog-control" aria-label="Map finish year" value={selected} onChange={e=>setYear(e.target.value)}>
        <option value="">All years</option>{years.map(y=><option key={y} value={y}>Finished in {y}</option>)}
      </select>
    </div>
    <p className="text-xs text-gray-400">Top eight · {selected && 'Only titles finished that year · '}Select a tile to explore the full group.</p>
    {rows.length ? <div className="fx-canvas" key={metric+selected}><Tiles rows={rows} metric={metric} open={open}/></div>
      : <p role="status">No matching data for this measure.</p>}
  </section>;
}

function Compare({ group, groups, open }: { group: Group; groups: Group[]; open: Open }) {
  const [id, setId] = useState('');
  const others = groups.filter(g => g.id !== group.id).sort((a,b)=>a.name.localeCompare(b.name));
  const other = others.find(g=>g.id === id);
  if (!others.length) return null;
  return <section className="stats-panel space-y-3">
    <div className="fx-toolbar"><h2>Compare with</h2>
      <select className="anilog-control" aria-label="Compare with" value={other?.id || ''} onChange={e=>setId(e.target.value)}>
        <option value="">Choose a group</option>{others.map(g=><option value={g.id} key={g.id}>{g.name}</option>)}
      </select></div>
    {other && <table className="fx-table"><thead><tr><th>Measure</th><th>{group.name}</th><th><button className="underline" onClick={()=>open(other)}>{other.name} ↗</button></th></tr></thead>
      <tbody>{[ ['Time',duration(group),duration(other)], ['Completed', ...[group,other].map(g => g.completed + ' / ' + g.entries.length)],
        ['Mean score',average(group),average(other)], ['Rated',group.scores.length,other.scores.length],
        ...Object.entries(media).filter(([k])=>group.minutesByMedia[k] || other.minutesByMedia[k]).map(([k,name])=>[name, ...[group,other].map(g=>g.minutesByMedia[k] ? exactTime(g.minutesByMedia[k]) : '—')]),
        ['Missing time',group.unknownTimeCount,other.unknownTimeCount]
      ].map(([label,a,b])=><tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table>}
  </section>;
}

type Props = {
  group: Group; stats: Stats; library: LibraryEntry[]; catalogue: Catalogue; context: string;
  compareFriend?: () => void;
  back: () => void; open: Open; select: (entry: LibraryEntry) => void;
  edit?: (entry: LibraryEntry, trigger: HTMLButtonElement) => void;
  hide?: (trigger: HTMLButtonElement) => void;
};

export function FranchiseExplorer({ group, stats, library, catalogue, context, compareFriend, back, open, select, edit, hide }: Props) {
  const { rows, rated, related } = useMemo(()=>exploreGroup(group,catalogue,library),[group,catalogue,library]);
  const history=useMemo(()=>franchiseHistory(group,catalogue),[group,catalogue]);
  const heading=useRef<HTMLHeadingElement>(null);
  function showTitles(kind:string, nextStatus='') {
    setMedium(kind);
    setQuery('');
    setStatus(nextStatus);
    setSort('time');
    requestAnimationFrame(()=>{
      heading.current?.focus({preventScroll:true});
      heading.current?.scrollIntoView({block:'start'});
    });
  }
  const branchSelect = useRef<HTMLSelectElement>(null);
  const [focus,setFocus] = useState('');
  const [medium,setMedium] = useState('');
  const [status,setStatus] = useState('');
  const [sort,setSort] = useState('release');
  const [query,setQuery] = useState('');
  const center = rows.find(r=>r.id===focus) || rows.find(r=>r.edges.length) || rows[0];
  const time = (id:string) => stats.times[id];
  const biggest = [...rows].sort((a,b)=>time(b.id).minutes-time(a.id).minutes);
  const art = biggest.find(r=>poster(r.entry))?.entry;
  const visible = rows.filter(r=>(!medium || r.medium === medium) && (!status || r.status === status)
    && String(r.entry.title || '').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a,b)=>
    (sort==='time' ? time(b.id).minutes-time(a.id).minutes : sort==='score' ? b.score-a.score :
      (a.year || Infinity)-(b.year || Infinity)) || String(a.entry.title || '').localeCompare(b.entry.title,undefined,{numeric:true}));
  const formats = Object.entries(media).filter(([key])=>rows.some(r=>r.medium===key));
  const peak = rated[0], low = rated.at(-1);
  const samples = [peak, ...(low && low.score !== peak.score ? [low] : [])].filter(Boolean);
  return <article className="fx-page space-y-4">
    <div className="fx-toolbar"><button className="anilog-control" onClick={back}><ArrowLeft size={16}/> Back to Stats</button><small>{context}</small></div>
    <header className="fx-hero">
      {art && <img alt="" src={art.bannerUrl || poster(art)}/>}
      <div><small>{group.franchises.length > 1 ? group.franchises.length+' series' : 'Franchise'} · {formats.map(([,name])=>name).join(' / ')}</small>
        <h1>{group.name}</h1>
        <p>{group.minutes > 0 && <>{(100*group.minutes/stats.minutes).toLocaleString(undefined,{maximumFractionDigits:1})}% of time in this view · </>}
          {group.completed} of {rows.length} completed{group.unknownTimeCount > 0 && ' · '+group.unknownTimeCount+' missing time'}</p>
        <div className="flex flex-wrap gap-x-8 gap-y-2 mt-5">
          <div><small>Time invested</small><strong>{duration(group)}</strong></div>
          <div><small>Mean of {rated.length} rated</small><strong>{average(group)}</strong></div>
        </div>
      </div>
    </header>
    {compareFriend && <button className="anilog-control" onClick={compareFriend}>Compare shared titles with my library ↗</button>}
    <section className="stats-panel space-y-3">
      <div className="fx-toolbar"><h2>Across media</h2><button className="text-sm underline" onClick={()=>{setMedium('');setStatus('');setQuery('');}}>Clear filters</button></div>
      <div className="fx-formats">{formats.map(([key,name])=>{
        const items = rows.filter(r=>r.medium===key);
        const minutes = group.minutesByMedia[key] || 0;
        return <button key={key} aria-pressed={medium===key} onClick={()=>showTitles(medium===key?'':key)}>
          <strong>{name}</strong><span>{items.length} {items.length===1?'title':'titles'} · {items.every(r=>time(r.id).unknown) ? 'Unlogged' : exactTime(minutes)}</span>
          {group.minutes>0 && <small>{(minutes/group.minutes*100).toFixed(1)}% of time</small>}
          <div className="stats-progress"><span style={{width:100*minutes/Math.max(1,group.minutes)+'%'}}/></div>
        </button>;
      })}</div>
      {history.plans>0 && <button className="fx-pick" onClick={()=>showTitles('','planned')}>
        <small>Planned · {history.plans}</small><span>{history.estimated ? '~'+exactTime(history.remaining)+' left across '+history.estimated+' of '+history.plans : 'Length unknown'}</span><ArrowUpRight size={15}/>
      </button>}
      {history.first && <button className="fx-pick" onClick={()=>select(history.first)}>
        <small>First recorded start</small><span>{history.first.title}</span><time>{history.first.startedAt}</time>
      </button>}
      {history.last && <button className="fx-pick" onClick={()=>select(history.last)}>
        <small>Last update</small><span>{history.last.title}</span><time>{new Date(history.lastUpdate).toLocaleDateString()}</time>
      </button>}
      {samples.map((r,i)=><button key={r.id} className="fx-pick" onClick={()=>select(r.entry)}>
        <small>{i?'Lowest':'Highest'} rated</small><span>{r.entry.title}</span><b>{r.score}/10</b></button>)}
    </section>
    <section className="stats-panel space-y-3">
      <div className="fx-toolbar"><h2 ref={heading} tabIndex={-1} className="scroll-mt-24" aria-live="polite">Titles · {visible.length}</h2>
        <select className="anilog-control" aria-label="Order titles" value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="release">Release year</option><option value="time">Time invested</option><option value="score">Rating</option>
        </select></div>
      <div className="fx-toolbar"><input type="search" aria-label="Find a title" placeholder="Find a title" className="anilog-control grow" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select className="anilog-control" aria-label="Title status" value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">All statuses</option>{Object.entries(statuses).map(([key,name])=><option key={key} value={key}>{name} ({rows.filter(r=>r.status===key&&(!medium||r.medium===medium)).length})</option>)}
        </select></div>
      {medium && <button className="anilog-control" onClick={()=>setMedium('')}>{media[medium]} ×</button>}
      {!visible.length && <p role="status">No matching titles. Try clearing the filters.</p>}
      <div className="divide-y divide-white/10">{visible.map(r=><div key={r.id} className="fx-row">
        <button onClick={()=>select(r.entry)}>{poster(r.entry) && <img src={poster(r.entry)} loading="lazy" alt=""/>}
          <span>{r.entry.title}<small>{[r.year || 'Year unknown',media[r.medium],statuses[r.status] || r.status,r.score ? r.score+'/10' : '',time(r.id).unknown?'Unlogged':exactTime(time(r.id).minutes)].filter(Boolean).join(' · ')}</small>
          <small>{timeOrigin(r.entry,time(r.id))}{history.estimates.has(r.id) && ' · ~'+exactTime(history.estimates.get(r.id))+' left'}</small></span></button>
        <button aria-label={'Connections for '+r.entry.title} aria-pressed={center===r} onClick={()=>{setFocus(r.id);branchSelect.current?.focus();}}><GitBranch size={16}/></button>
        {edit && <button aria-label={'Edit group for '+r.entry.title} onClick={e=>edit(r.entry,e.currentTarget)}><Pencil size={15}/></button>}
      </div>)}</div>
      {hide && <button className="anilog-control" onClick={e=>hide(e.currentTarget)}>Hide group from Stats and profile ({rows.length})</button>}
    </section>
    <section className="stats-panel space-y-3">
      <div className="fx-toolbar"><h2>Connections</h2>
        <select ref={branchSelect} aria-label="Explore connections from" className="anilog-control" value={center.id} onChange={e=>setFocus(e.target.value)}>
          {rows.map(r=><option key={r.id} value={r.id}>{r.entry.title}</option>)}
        </select></div>
      <div className="fx-branches">
        <button className="fx-root" onClick={()=>select(center.entry)}>{poster(center.entry) && <img src={poster(center.entry)} alt=""/>}
          <span><small>{center.year || media[center.medium]}</small>{center.entry.title} ↗</span></button>
        <div>{center.edges.length ? center.edges.map(edge=>edge.entry ?
          <button key={edge.key} onClick={()=>setFocus(entryId(edge.entry))}><small>{edge.label}</small>{edge.title}</button>
          : <a key={edge.key} href={edge.url} target="_blank" rel="noopener noreferrer"><small>{edge.label} · Catalogue ↗</small>{edge.title}</a>)
          : rows.filter(r=>r!==center).map(r=><button key={r.id} onClick={()=>setFocus(r.id)}><small>Same group</small>{r.entry.title}</button>)}
        {!center.edges.length && rows.length===1 && <p className="text-gray-400 text-sm">No confirmed links available.</p>}</div>
      </div>
      <p className="text-xs text-gray-400">Select a branch to follow its connections. Prequels and sequels follow catalogue links. Group membership alone implies no order.</p>
      {related.length>0 && <details className="stats-disclosure"><summary>Related catalogue titles · {related.length}</summary>
        <p className="p-3 text-xs text-gray-400">Outside this list. Tracking status is unknown. These titles add no time.</p>
        {related.map(e=><a key={e.key} className="flex items-center gap-2 p-3 text-sm" href={e.url} target="_blank" rel="noopener noreferrer">{e.title}<ArrowUpRight size={14}/></a>)}
      </details>}
    </section>
    <Compare group={group} groups={stats.groups} open={open}/>
  </article>;
}
