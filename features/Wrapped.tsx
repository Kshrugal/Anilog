import { useEffect, useMemo, useState } from 'react';
import { analyticsMedia, entryId, exactTime, type LibraryEntry } from '../services/analytics';
import { mediumName, rating, type StatsData } from '../services/stats-history';
import { historyEvent, readHistory, type SteamObservation } from '../services/steam-history';
import { datedLibrary, localDay, months, periodName, recap } from '../services/wrapped';
import { MediaPoster } from './MediaPoster';
import { WrappedCard } from './WrappedCard';
import './wrapped.css';

type Props={entries:LibraryEntry[]; stats:StatsData; ownerId:string; scope:string; groupLabel:string;
  open:(g:StatsData['groups'][number])=>void; select:(e:LibraryEntry)=>void; loading:boolean};
const dateLabel=(day:string)=>months[Number(day.slice(5,7))-1].slice(0,3)+' '+Number(day.slice(-2));
const scoreText=(n:number)=>n?n.toFixed(2):'—';

export function Wrapped({entries,stats,ownerId,scope,groupLabel,open,select,loading}:Props) {
  const [history,setHistory]=useState<SteamObservation[]>([]);
  const [error,setError]=useState(false);
  const [period,choose]=useState('');
  const [limit,show]=useState(6);
  const today=localDay(new Date());
  useEffect(()=>{
    function reload() {
      try { setHistory(readHistory(ownerId)||[]);setError(false); }
      catch { setHistory([]);setError(true); }
    }
    reload();
    window.addEventListener(historyEvent,reload);
    window.addEventListener('storage',reload);
    return ()=>{window.removeEventListener(historyEvent,reload);window.removeEventListener('storage',reload);};
  },[ownerId]);
  const library=useMemo(()=>datedLibrary(entries,history,today),[entries,history,today]);
  const year=library.years.includes(period.slice(0,4))?period.slice(0,4):library.years[0];
  const key=year && period.startsWith(year) ? period : year;
  const data=useMemo(()=>key && recap(library.events,key,today,stats),[library,key,today,stats]);
  if (!key || !data) return <section className="stats-panel space-y-3">
    <h2>AniLog Wrapped</h2><p className="text-sm text-gray-300">Add start or completion dates to your titles to see a recap here. Dated VN sessions also count.</p>
    {library.missing>0 && <p>{library.missing} completed without dates</p>}
  </section>;
  const {now,before,prior,discovery,biggest,groups,favorites,milestones,total,next}=data;
  const monthly=key.length===7;
  const byMonth=months.map((name,i)=>{
    const id=year+'-'+String(i+1).padStart(2,'0');
    return {id,name,count:now.buckets.get(id)?.length||0};
  });
  const max=Math.max(1,...byMonth.map(m=>m.count));
  const change=(value:string)=>{choose(value);show(6);};
  const highlight=(label:string,item:LibraryEntry,note:string)=><button type="button" className="wrap-title" onClick={()=>select(item)}>
    <MediaPoster alt="" src={item.imageUrl} className="object-cover" kind={analyticsMedia(item)==='game'?'game':undefined}/>
    <span><small>{label}</small><strong>{item.title}</strong><small>{note}</small></span>
  </button>;
  return <section className="wrapped space-y-4" aria-label="AniLog Wrapped">
    <div className="wrap-tools">
      <h2>AniLog Wrapped</h2>
      <select className="anilog-control" aria-label="Recap year" value={year} onChange={e=>change(e.target.value)}>
        {library.years.map(y=><option key={y}>{y}</option>)}
      </select>
      <select className="anilog-control" aria-label="Recap month" value={key} onChange={e=>change(e.target.value)}>
        <option value={year}>Full year</option>
        {byMonth.filter(m=>m.id<=today.slice(0,7)).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </div>
    {!now.activity ? <div className="stats-panel"><p>No dated records for {periodName(key)}.</p>
      <button className="anilog-control mt-3" onClick={()=>change(year)}>Back to {year}</button></div> :
    <div className="wrap-layout">
      <div className="space-y-4 min-w-0">
        <section className="stats-panel wrap-hero">
          <small>{scope} · {periodName(key)}{today.startsWith(key)?' so far':''}</small>
          <h3>{now.finished.length} {now.finished.length===1?'finish':'finishes'}</h3>
          <div className="wrap-values">
            {[[now.starts,'Started'],[now.days,'Active days'],[scoreText(now.average),'Mean score'],[now.streak,'Best streak']].map(([n,label])=>
              <div key={label}><strong>{n}</strong><p>{label}</p></div>)}
          </div>
          {!monthly && <div className="wrap-bars" aria-label="Finishes by month">{byMonth.map(m=>
            <button key={m.id} disabled={m.id>today.slice(0,7)} aria-label={m.name+' · '+m.count+' finishes'} title={m.name+' · '+m.count+' finishes'}
              onClick={()=>change(m.id)}><small>{m.count||''}</small><span style={{height:Math.max(3,62*m.count/max)}}/>{m.name.slice(0,1)}</button>)}</div>}
          <div className="wrap-mix">{Object.entries(now.mix).filter(([,n])=>n).map(([id,n])=><small key={id}>{mediumName[id]} · {n}</small>)}
            {now.rated>0 && <small>{now.rated} rated</small>}</div>
        </section>
        <section className="stats-panel space-y-3">
          <h2>Standout moments</h2>
          <div className="wrap-highlights">
            {discovery && highlight(discovery.favorite?'Favorite discovery':'Top-rated start',discovery,rating(discovery)?rating(discovery)+'/10':'Favorite')}
            {biggest && highlight('Biggest investment',biggest,exactTime(stats.times[entryId(biggest)].minutes)+' lifetime')}
            {groups[0] && <button className="wrap-note" onClick={()=>open(groups[0].group)}>
              <small>Top {groupLabel}</small><strong>{groups[0].group.name}</strong>
              <p>{groups[0].count} finished{groups[0].time>0?' · '+exactTime(groups[0].time)+' lifetime':''}</p></button>}
            {now.peak && <div className="wrap-note"><small>Most active day</small><strong>{dateLabel(now.peak[0])}</strong><p>{now.peak[1]} {now.peak[1]===1?'record':'records'}</p></div>}
            {!monthly && now.best && <button className="wrap-note" onClick={()=>change(now.best.month)}><small>Highest-rated month</small>
              <strong>{months[Number(now.best.month.slice(5))-1]}</strong><p>{scoreText(now.best.score)}/10 · {now.best.count} rated</p></button>}
            {now.sessionMinutes>0 && <div className="wrap-note"><small>VN sessions</small><strong>{exactTime(now.sessionMinutes)}</strong><p>Journal time</p></div>}
            {now.steamMinutes>0 && <div className="wrap-note"><small>Steam increases detected</small><strong>{exactTime(now.steamMinutes)}</strong><p>By sync date on this device</p></div>}
          </div>
          {!!groups.length && <p>{loading?'Updating catalogue… ':''}Time rankings use lifetime hours for titles finished in this period, including estimates.</p>}
        </section>
        <section className="stats-panel space-y-3">
          <h2>Compared with {periodName(prior)}</h2>
          {before.activity ? <>
            {today.startsWith(key) && <p>Through {dateLabel(data.end)} of the previous {monthly?'month':'year'}</p>}
            <div className="wrap-compare">
              {[[before.finished.length,now.finished.length,'Finishes'],[before.days,now.days,'Active days'],[scoreText(before.average),scoreText(now.average),'Mean score']].map(([a,b,name])=>
                <div key={name}><p>{name}</p><strong>{a} → {b}</strong></div>)}
            </div>
          </> : <p>No dated records in the comparison period.</p>}
        </section>
        <section className="stats-panel space-y-3">
          <h2>Milestones</h2>
          <p>{total} dated finishes through {periodName(key)} · {next-total} to reach {next}</p>
          <progress aria-label="Next finish milestone" value={total} max={next}/>
          {milestones.length>0 && <div className="wrap-highlights">{milestones.slice(-4).reverse().map(e=>
            <div key={e.milestone}>{highlight('#'+e.milestone+' · '+dateLabel(e.day),e.item,mediumName[analyticsMedia(e.item)])}</div>)}</div>}
        </section>
      </div>
      <WrappedCard key={key} data={data} period={key} scope={scope}/>
    </div>}
    {favorites.length>0 && <section className="stats-panel space-y-3">
      <h2>Finished in {periodName(key)}</h2>
      <div className="wrap-favorites">{favorites.slice(0,limit).map(item=><div key={entryId(item)}>
        {highlight(mediumName[analyticsMedia(item)],item,rating(item)?rating(item)+'/10':'Unrated')}</div>)}</div>
      {limit<favorites.length && <button className="anilog-control" onClick={()=>show(limit+12)}>More finishes</button>}
    </section>}
    {error && <p role="status">Steam observations are unavailable on this device.</p>}
    <details className="stats-disclosure"><summary>What counts in Wrapped?</summary>
      <div className="space-y-2 px-4 pb-4">
        <p>Like Timeline, this counts saved entries in your media filter. Milestones count dated finishes up to the end of the selection. Future dates and {library.missing} undated completions are excluded.</p>
        <p>Active days use starts, finishes and VN sessions. Steam observations use UTC sync dates and stay separate. They may overlap journal time. Missing activity dates can shorten streaks.</p>
        <p>Scores and favorites reflect your library today. Discoveries use start dates. Average scores use rated finishes only. Top groups use known lifetime hours across finishes, then finish count.</p>
      </div>
    </details>
  </section>;
}
