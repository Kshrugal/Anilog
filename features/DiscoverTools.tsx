import { Link } from 'react-router-dom';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Check, Plus, SlidersHorizontal } from 'lucide-react';
import { AnimeCard } from '../App';
import { emptyFilters, filterResults } from '../services/discovery';
import { searchProfileArtwork } from '../services/profile-artwork';
import { searchStudios } from '../services/anilist';
import { searchPeople } from '../services/people-search';
import { resolveMemberships } from '../services/franchises';
import { rankTitles } from '../services/title-search';
import { profileMediaId } from '../services/profile';
import { gameCatalogue } from '../services/game-catalogue';
import { MediumIcon } from './TitleControls';

export const DiscoverContext = createContext({
  filters: emptyFilters, saved: new Map<string,any>(), library: [] as any[],
  plan: null as null | ((entry:any)=>Promise<void>), pending: [] as string[],
});

export function TitleFilters({ filters, change, signedIn, gamesOnly }) {
  const active = Object.keys(emptyFilters).filter(key => filters[key] !== emptyFilters[key]).length;
  return <details className="discover-filters anilog-surface">
    <summary><SlidersHorizontal size={15}/> Filters {active > 0 && <span>· {active} active</span>}</summary>
    <div>
      {signedIn && <label className="flex items-center gap-2"><input type="checkbox" checked={filters.hideCompleted}
        onChange={event => change({...filters,hideCompleted:event.target.checked})}/>Hide completed</label>}
      {!gamesOnly && <>
        <label>Release year<input className="anilog-control" placeholder="Any year" inputMode="numeric" maxLength={4}
          value={filters.year} onChange={event=>change({...filters,year:event.target.value.replace(/\D/g,'')})}/></label>
        <label>Release status<select className="anilog-control" value={filters.status} onChange={event=>change({...filters,status:event.target.value})}>
          <option value="">Any status</option><option value="FINISHED">Finished</option><option value="RELEASING">Ongoing</option>
          <option value="NOT_YET_RELEASED">Upcoming</option><option value="HIATUS">On hiatus</option>
        </select></label>
        <label>Runtime<select className="anilog-control" value={filters.duration} onChange={event=>change({...filters,duration:event.target.value})}>
          <option value="">Any length</option>{[15,30,60,120,600,1800].map(n=><option key={n} value={n}>Up to {n>=60?n/60+' hr':n+' min'}</option>)}
        </select></label>
        <label>Sort by<select className="anilog-control" value={filters.sort} onChange={event=>change({...filters,sort:event.target.value})}>
          <option value="">Default order</option><option value="popularity">Most popular</option><option value="averageRating">Highest rated</option><option value="seasonYear">Newest</option>
        </select></label>
      </>}
      <button className="anilog-control" disabled={!active} onClick={()=>change(emptyFilters)}>Reset filters</button>
    </div>
    {!gamesOnly && <p>Filters apply to loaded titles with matching metadata. Runtime uses episode length for anime and estimated reading time for VNs.</p>}
  </details>;
}

export function PlanButton({ item }) {
  const {saved,plan,pending} = useContext(DiscoverContext);
  if (!plan) return null;
  const id = profileMediaId(item);
  const current = saved.get(id);
  const title = item.title || item.canonicalTitle || item.attributes?.canonicalTitle;
  const label = current?.status === 'watching' && ['vn','manga'].includes(current.mediaType) ? 'Reading' : current?.status;
  return current ? <span className="result-status"><Check size={14}/>{label || 'In library'}</span>
    : <button type="button" className="result-plan" disabled={pending.includes(id)}
        aria-label={'Add ' + title + ' to Planned'} title={item.mediaType==='game'?'Add to Planned without posting activity':'Add to Planned and post to followers'}
        onClick={()=>void plan(item)}><Plus size={15}/>{pending.includes(id)?'Adding…':'Planned'}</button>;
}

export function BrowseTile({ item, onSelect, meta = undefined, reason = '' }) {
  const media = item.attributes ? { ...item.attributes, ...item, kitsuId:item.id } : item;
  return <div className="min-w-0 discover-tile">
    <AnimeCard anime={media} onCardClick={()=>onSelect(item)} catalogueMeta={meta} />
    <PlanButton item={item}/>
    {reason && <p className="mt-1 text-xs text-gray-300 break-words">{reason}</p>}
  </div>;
}

export function BrowseRail({ title, items, onSelect, reasons = new Map() }) {
  const {filters, saved} = useContext(DiscoverContext);
  const matches = filterResults(items,filters,saved);
  return <section className="space-y-3">
    {title && <h3 className="text-xl font-bold">{title}</h3>}
    {!matches.length && <p className="text-sm text-gray-400">No matches in this chart.</p>}
    <div className="discover-rail flex gap-4 overflow-x-auto snap-x pb-2">
      {matches.map(item=><div key={item.id} className="w-36 sm:w-40 shrink-0 snap-start">
        <BrowseTile item={item} onSelect={onSelect} reason={reasons.get(item.id)}/>
      </div>)}
    </div>
  </section>;
}

export const scopes = { titles:'Titles', characters:'Characters', franchises:'Franchises', studios:'Studios', people:'People' };
export function ExploreDirectory({ scope, term, db, appId, uid, openUser, openTitle, search }) {
  const {library} = useContext(DiscoverContext);
  const [result,setResult] = useState<{key:string; rows:any[]; error?:boolean}>();
  const [attempt,retry] = useState(0);
  const key = JSON.stringify([scope,term,uid,attempt]);
  const families = useMemo(()=>{
    if (scope !== 'franchises') return [];
    const pool = [...new Map([...gameCatalogue,...library].map(item=>[profileMediaId(item),item])).values()];
    const groups = resolveMemberships(pool);
    const saved = new Set(library.filter(item=>!item.hiddenFromStats).map(profileMediaId));
    return pool.map(item=>{
      const id=profileMediaId(item);
      const group=groups[id];
      const name=item.franchiseName || group?.franchise || item.title;
      return {id,saved:saved.has(id),title:item.title, alternateTitle:name, synonyms:[group?.universe].filter(Boolean),name,item};
    });
  },[scope,library]);
  useEffect(()=>{
    if (term.length<2) return;
    const controller = new AbortController();
    const {signal}=controller;
    const timer = setTimeout(async()=>{
      try {
        let rows:any[];
        if (scope==='people') rows=await searchPeople(db,appId,uid,term.replace(/^@/,''));
        else if (scope==='studios') rows=await searchStudios(term,signal);
        else if (scope==='franchises') rows=rankTitles(term,families).filter(match=>match.score>=73).map(match=>match.title);
        else {
          const results=await Promise.allSettled((['anilist','vndb'] as const).map(source=>searchProfileArtwork(term,'characters',source,signal)));
          if (results.every(result=>result.status==='rejected')) throw new Error();
          rows=results.flatMap(result=>result.status==='fulfilled'?result.value:[]).map(entry=>({...entry,
            url:entry.source==='anilist'?'https://anilist.co/character/'+entry.id.split(':')[1]:'https://vndb.org/'+entry.id.split(':')[1]}));
        }
        if(!signal.aborted) setResult({key,rows});
      } catch { if(!signal.aborted) setResult({key,rows:[],error:true}); }
    },scope==='franchises'?0:400);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[scope,term,key,db,appId,uid,families]);
  const current=result?.key===key?result:null;
  return <section className="space-y-3">
    {scope==='franchises' && <p className="text-sm text-gray-400">Search your library and the game catalogue by series, universe or title.</p>}
    {term.length<2 ? <p className="text-gray-400">Enter at least two characters.</p> : !current ? <p role="status">Searching…</p> :
      current.error ? <button className="anilog-control" onClick={()=>retry(value=>value+1)}>Search unavailable · Retry</button> :
      <div className="directory-grid">{!current.rows.length && <p role="status">No matches found.</p>}
        {current.rows.map(row=>row.uid ? <button key={row.uid} onClick={()=>openUser(row)}>@{row.username}</button>
          :row.item ? <div className="fx-result" key={row.id}><button onClick={()=>openTitle(row.item)}><MediumIcon kind={row.item.mediaType}/><span>{row.title}<small>{row.name}</small></span></button>
            {row.saved && <Link to="/stats" state={{franchiseEntry:String(row.item.kitsuId || row.item.id || row.id)}}>Explore franchise ↗</Link>}</div>
          : <a key={row.id} href={row.url} target="_blank" rel="noopener noreferrer">
            {row.imageUrl && <img src={row.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
            <span>{row.title}<small>{row.source==='vndb'?'VNDB':'AniList'} ↗</small></span></a>)}
      </div>}
    {scope==='franchises' && term.length>=2 && <button className="anilog-control" onClick={search}>Search all titles for “{term}”</button>}
  </section>;
}
