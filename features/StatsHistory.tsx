import React, { useEffect, useMemo, useState } from 'react';
import { analyticsMedia, entryId, exactTime, statusOf, type LibraryEntry } from '../services/analytics';
import { mean, mediumName, patterns, rating, timeline, type StatsData } from '../services/stats-history';
import { historyEvent, readHistory, setHistory, type SteamObservation } from '../services/steam-history';
import type { Catalogue } from '../services/franchises';
import './stats-history.css';

type Props = { entries: LibraryEntry[]; stats: StatsData; onSelect: (entry:LibraryEntry)=>void };
const scoreLabel = (value:number) => value ? value.toFixed(2) : 'Unrated';
const monthLabel = new Intl.DateTimeFormat(undefined,{month:'long',year:'numeric',timeZone:'UTC'});
const shortDay = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'UTC'});

function HistoryTitle({item, detail, onSelect, date}:Pick<Props,'onSelect'> & {item:LibraryEntry; detail:string; date?:string}) {
  const cover = item.imageUrl || item.attributes?.posterImage?.small;
  return <button className="stats-title-row history-row" onClick={()=>onSelect(item)}>
    {date && <time dateTime={date}>{shortDay.format(new Date(date))}</time>}
    {cover && <img alt="" src={cover} loading="lazy" decoding="async"/>}
    <span className="min-w-0 flex-1"><small>{detail}</small><strong>{item.title}</strong></span>
    {rating(item)>0 && <b>{rating(item)}/10</b>}
  </button>;
}

function HistoryMonth({month, events, onSelect, expanded}:{month:string; events:ReturnType<typeof timeline>['months'][number][1]; expanded:boolean} & Pick<Props,'onSelect'>) {
  const [limit,setLimit] = useState(30);
  const [open,setOpen] = useState(expanded);
  return <details className="stats-disclosure history-month" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>{monthLabel.format(new Date(month+'-01'))}<span>{events.length} {events.length===1?'event':'events'}</span></summary>
    {open && <div className="history-line">{events.slice(0,limit).map(({day,item,kind,minutes,milestone},i)=>
      <React.Fragment key={day+entryId(item)+kind+i}>
        {milestone && <div className="history-mark">✦ {milestone===1?'First dated finish':milestone+' dated finishes'}</div>}
        <HistoryTitle item={item} date={day} onSelect={onSelect} detail={[
          kind==='Steam'?'Steam sync':kind==='Session'?'Reading session':kind, mediumName[analyticsMedia(item)],
          minutes ? (kind==='Steam'?'+':'')+exactTime(minutes):''
        ].filter(Boolean).join(' · ')}/>
      </React.Fragment>)}
      {limit<events.length && <button className="anilog-control" onClick={()=>setLimit(limit+30)}>Show more</button>}
    </div>}
  </details>;
}

export function StatsTimeline({entries,stats,onSelect,ownerId}:Props & {ownerId?:string}) {
  const [year,setYear] = useState('');
  const [kind,setKind] = useState('');
  const [search,setSearch] = useState('');
  const [oldest,setOldest] = useState(false);
  const [history,setRows] = useState<SteamObservation[] | null>(null);
  const [storageError,setError] = useState(false);
  const [showMissing,setShowMissing] = useState(false);
  useEffect(()=>{
    if (!ownerId) return;
    const reload = () => {
      try { setRows(readHistory(ownerId)); setError(false); } catch { setError(true); }
    };
    reload();
    window.addEventListener(historyEvent,reload);
    window.addEventListener('storage',reload);
    return ()=>{window.removeEventListener(historyEvent,reload);window.removeEventListener('storage',reload);};
  },[ownerId]);
  function toggleHistory() {
    try {
      setHistory(ownerId,!history);
      setRows(history?null:[]);
      setError(false);
      if (kind==='Steam') setKind('');
    } catch { setError(true); }
  }
  const data = useMemo(()=>timeline(entries,!!ownerId,history || []),[entries,ownerId,history]);
  const years = [...new Set(data.months.map(([key])=>key.slice(0,4)))];
  const current = years.includes(year)?year:'';
  const matches = (item:LibraryEntry)=>String(item.title).toLowerCase().includes(search.trim().toLowerCase());
  const months = data.months.filter(([key])=>key.startsWith(current)).map(([key,rows])=>{
    const selected = rows.filter(r=>matches(r.item) && (!kind || (kind==='Milestones'?r.milestone:r.kind===kind)));
    return {key,events:oldest?selected:selected.reverse()};
  }).filter(row=>row.events.length);
  if (oldest) months.reverse();
  const undated = data.undated.filter(matches);
  const largest = Math.max(1,...Object.values(stats.years).map(r=>r.entries.length));
  return <section className="stats-panel space-y-4 history">
    <div className="stats-panel-heading"><h2>Media timeline</h2><span>{data.total} dated {data.total===1?'finish':'finishes'} · {data.days.size} {data.days.size===1?'day':'days'} with records</span></div>
    {!!years.length && <div className="history-years">{years.map(y=>{
      const row = stats.years[y];
      return <button key={y} className="stats-year" aria-pressed={current===y} onClick={()=>setYear(y===current?'':y)}>
        <b>{y}</b><small>{row?.entries.length || 0} finished{row?.minutes?' · '+exactTime(row.minutes):''}</small>
        <span className="stats-progress"><span style={{width:(row?.entries.length||0)*100/largest+'%'}}/></span>
      </button>;
    })}</div>}
    <div className="history-controls">
      <input className="anilog-control" type="search" aria-label="Find timeline title" placeholder="Find a title" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select className="anilog-control" aria-label="Completion year and event year" value={current} onChange={e=>setYear(e.target.value)}>
        <option value="">All years</option>{years.map(y=><option key={y}>{y}</option>)}
      </select>
      <select className="anilog-control" aria-label="Event type" value={kind} onChange={e=>setKind(e.target.value)}>
        <option value="">All events</option>{['Started','Finished','Milestones',...(ownerId?['Session']:[]),...(history?['Steam']:[])].map(k=><option key={k} value={k}>{k==='Steam'?'Steam syncs':k==='Session'?'VN sessions':k}</option>)}
      </select>
      <button className="anilog-control" onClick={()=>setOldest(!oldest)}>{oldest?'Oldest first ↑':'Newest first ↓'}</button>
    </div>
    <div className="space-y-2">
      {months.map(({key,events},i)=><HistoryMonth key={key+kind+current+oldest+Boolean(search)+i} month={key} events={events} expanded={i===0} onSelect={onSelect}/>)}
      {!months.length && <p role="status">No dated events match this view.</p>}
    </div>
    {undated.length>0 && <details className="stats-disclosure" onToggle={e=>setShowMissing(e.currentTarget.open)}><summary>Missing dates · {undated.length}</summary>
      <div className="max-h-72 overflow-y-auto">{showMissing && undated.map(item=><HistoryTitle key={entryId(item)} item={item} onSelect={onSelect} detail={statusOf(item)==='completed'?'Finish unknown':'Start unknown'}/>)}</div>
    </details>}
    <p>Year cards show total time on titles finished that year. Scores reflect current ratings. Milestones count dated finishes in the selected medium.</p>
    {ownerId && <details className="stats-disclosure"><summary>Steam history · {history?'On':'Off'}</summary>
      <div className="p-4 space-y-3 text-sm">
        <p>Keep up to 2,000 daily title records for this account on this browser. Only increases observed during future syncs here are saved, dated by sync in UTC. Imports and manual game overrides are excluded.</p>
        <p>Session and sync records can overlap. Neither adds time to Stats. Anyone with access to this browser’s storage could read local records.</p>
        <button className="anilog-control" onClick={toggleHistory}>{history?'Turn off and erase local history':'Enable on this browser'}</button>
        {storageError && <p role="alert">Browser storage unavailable.</p>}
      </div>
    </details>}
  </section>;
}

export function StatsPatterns({entries,stats,onSelect,catalogue,open}:Props & {catalogue:Catalogue;open:(group:StatsData['groups'][number])=>void}) {
  const data = useMemo(()=>patterns(entries,stats,catalogue),[entries,stats,catalogue]);
  const [section,setSection] = useState('Habits');
  const [expanded,setExpanded] = useState('');
  const [daily,setDaily] = useState('60');
  const [popular,setPopular] = useState(false);
  const minutes = (e:LibraryEntry)=>stats.times[entryId(e)].minutes;
  const row = (item:LibraryEntry,detail:string)=><HistoryTitle key={entryId(item)} item={item} detail={detail} onSelect={onSelect}/>;
  const shelf = (name:string,items:LibraryEntry[],value:string,percent:number)=>
    <details key={name} className="stats-disclosure history-bar" open={expanded===name} onToggle={e=>{if (e.currentTarget.open) setExpanded(name); else setExpanded(prev=>prev===name?'':prev);}}>
      <summary><span>{name}<small>{items.length} {items.length===1?'title':'titles'}</small></span>
        <span className="stats-progress"><span style={{width:percent+'%'}}/></span><b>{value}</b></summary>
      <div className="max-h-72 overflow-auto">{expanded===name && items.map(item=>row(item,mediumName[analyticsMedia(item)]+' · '+(stats.times[entryId(item)].unknown?'Time unknown':exactTime(minutes(item)))))}</div>
    </details>;
  const trend = (name:string,items:LibraryEntry[])=>shelf(name,items,scoreLabel(mean(items)),mean(items)*10);
  const dated = Object.entries(stats.years).sort(([a],[b])=>b.localeCompare(a));
  const origins = data.pairs.filter(([a,b])=>rating(a)>rating(b)).length;
  const ties = data.pairs.filter(([a,b])=>rating(a)===rating(b)).length;
  const community = popular?data.gems:data.publicScores;
  return <div className="history space-y-4">
    <div className="anilog-segments stats-nav-small" role="group" aria-label="Insight category">
      {['Habits','Ratings over time','Adaptations','Community'].map(name=><button key={name} aria-pressed={section===name} onClick={()=>setSection(name)}>{name}</button>)}
    </div>
    {section==='Habits' && <>
      <section className="stats-panel space-y-3">
        <div className="stats-panel-heading"><h2>Where the time went</h2><span>Share of {exactTime(stats.minutes)}</span></div>
        {stats.groups.filter(g=>g.minutes>0).sort((a,b)=>b.minutes-a.minutes).slice(0,5).map(g=>
          <button className="history-share" key={g.id} onClick={()=>open(g)}>
            <strong>{g.name}</strong><span>{exactTime(g.minutes)} · {(g.minutes*100/stats.minutes).toFixed(1)}% ↗</span>
            <span className="stats-progress"><span style={{width:g.minutes*100/stats.minutes+'%'}}/></span>
          </button>)}
        {!stats.minutes && <p>No time logged yet.</p>}
      </section>
      <div className="history-columns">
        <section className="stats-panel space-y-3"><h2>Completion habits</h2>
          {data.media.map(([key,items])=>{
            const started = items.filter(e=>statusOf(e)!=='planned' || minutes(e)>0);
            const finished = started.filter(e=>statusOf(e)==='completed').length;
            return <div key={key} className="space-y-1">
              {shelf(mediumName[key],started,started.length?Math.round(100*finished/started.length)+'%':'—',100*finished/Math.max(1,started.length))}
              <small>{finished} finished · {items.filter(e=>statusOf(e)==='paused').length} paused · {items.filter(e=>statusOf(e)==='dropped').length} dropped</small>
            </div>;
          })}
          <p>Finished as a share of started titles. Unplayed plans are excluded.</p>
        </section>
        <section className="stats-panel space-y-3"><h2>Personal records</h2>
          {data.timed.length>0 && row(data.timed[0],'Most time · '+exactTime(minutes(data.timed[0])))}
          {data.spans.length>0 && row(data.spans[0].item,'Fastest finish · '+data.spans[0].days+' calendar day'+(data.spans[0].days===1?'':'s'))}
          {data.ongoing.length>0 && row(data.ongoing[0],'In progress since '+data.ongoing[0].startedAt)}
          {!data.timed.length && !data.spans.length && !data.ongoing.length && <p>Log time or dates to see records.</p>}
        </section>
      </div>
      {data.plans>0 && <section className="stats-panel space-y-3"><h2>Planned queue</h2>
        {data.estimated>0 && <div className="history-controls">
          <strong>{exactTime(data.backlog)} · {Math.ceil(data.backlog/Number(daily))} days</strong>
          <select className="anilog-control" aria-label="Daily viewing time" value={daily} onChange={e=>setDaily(e.target.value)}>
            {[15,30,45,60,90,120,180].map(n=><option key={n} value={n}>{n} min per day</option>)}
          </select>
        </div>}
        <p>{data.estimated} of {data.plans} planned titles have a known anime runtime or visual novel length estimate. The estimate excludes logged progress and skipped filler.</p>
      </section>}
    </>}
    {section==='Ratings over time' && <>
      <section className="stats-panel space-y-3"><h2>Ratings by finish year</h2>
        <p>Current average out of 10 for titles completed each year. Unrated titles do not affect the average.</p>
        {dated.length?dated.map(([y,r])=>trend(y,r.entries)):<p>No dated finishes yet.</p>}
      </section>
      <div className="history-columns">
        <section className="stats-panel space-y-3"><h2>Time vs enjoyment</h2>
          {[[0,120],[120,600],[600,1800],[1800,Infinity]].map(([lo,hi],i)=>{
            const items = data.timed.filter(e=>minutes(e)>=lo && minutes(e)<hi);
            return items.length?trend(['Under 2h','2 to <10h','10 to <30h','30h+'][i],items):null;
          })}
          <p>Average rating by total time invested. Only titles with time are included.</p>
        </section>
        <section className="stats-panel space-y-3"><h2>Release decades</h2>
          {data.eras.map(([era,items])=>trend(era+'s',items))}
          <p>{data.eras.reduce((n,[,items])=>n+items.length,0)} of {entries.length} titles have a known release year.</p>
        </section>
      </div>
    </>}
    {section==='Adaptations' && <section className="stats-panel space-y-3">
      <h2>Source vs adaptation</h2>
      {data.pairs.length>0 && <div className="history-summary"><b>{origins} source wins</b><b>{ties} tied</b><b>{data.pairs.length-origins-ties} adaptation wins</b></div>}
      <p>{data.pairs.length?'Each pair uses a direct catalogue link.':'Rate both sides of a confirmed cross-media adaptation to compare them here.'}</p>
      {data.pairs.map(([a,b])=><div className="history-columns border-t border-white/10" key={JSON.stringify([entryId(a),entryId(b)])}>
        {row(a,'Source · '+mediumName[analyticsMedia(a)])}{row(b,'Adaptation · '+mediumName[analyticsMedia(b)])}
      </div>)}
    </section>}
    {section==='Community' && <section className="stats-panel space-y-3">
      <div className="stats-panel-heading"><h2>{popular?'Hidden gems':'Biggest rating gaps'}</h2>
        <button className="anilog-control" onClick={()=>setPopular(!popular)}>{popular?'Show rating gaps':'Show hidden gems'}</button></div>
      <p>{popular?'Rated 8+ here and on fewer than 10,000 AniList lists.':'Compared with cached AniList averages on a 10-point scale.'} Coverage grows as catalogue data refreshes.</p>
      {community.slice(0,20).map(r=>row(r.item,popular?r.popularity.toLocaleString()+' lists':'AniList '+r.score.toFixed(1)+' · '+(r.gap>0?'+':'')+r.gap.toFixed(1)))}
      {!community.length && <p>No matching ratings with catalogue data yet.</p>}
    </section>}
  </div>;
}
