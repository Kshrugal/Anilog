import React, {useMemo,useState} from 'react';
import {kinds,maxMoments,readMoments,reviewTarget,type Moment} from '../services/moments';
import {profileMediaId,profileMediaType} from '../services/profile';
import './moments.css';

const mediaNames = {anime:'Anime',manga:'Manga',vn:'Visual novel',game:'Game'};
const prompts = {anime:'Episode or timestamp',manga:'Chapter or volume',vn:'Route or ending',game:'Quest or chapter'};
export function MomentEditor({items,medium,onChange}:{items:Moment[];medium:string;onChange:(value:Moment[])=>void}) {
  const [current,setCurrent] = useState('');
  const [removing,setRemoving] = useState('');
  const selected = items.find(m=>m.id===current);
  function patch(changes:Partial<Moment>) {
    onChange(items.map(m=>m===selected?{...m,...changes}:m));
  }
  function add() {
    const id=crypto.randomUUID();
    onChange([{id,kind:'Moment',location:'',text:'',spoiler:false,favorite:false},...items]);
    setCurrent(id);setRemoving('');
  }
  return <details className="moment-box">
    <summary>Private journal · {items.length}</summary>
    <div className="space-y-3 p-3">
      <p>Save the title to keep changes. Only review drafts can be published, separately from Journal.</p>
      {items.length>0 && <select className="anilog-control w-full" aria-label="Journal entry" value={current} onChange={e=>{setCurrent(e.target.value);setRemoving('');}}>
        <option value="">Choose an entry</option>
        {items.map((m,i)=><option key={m.id} value={m.id}>{m.favorite?'★ ':''}{m.kind} {items.length-i} · {m.spoiler?'Spoiler':m.location || m.text.slice(0,45)}</option>)}
      </select>}
      {selected && <div className="space-y-2">
        <div className="moment-controls">
          <select className="anilog-control" aria-label="Entry type" value={selected.kind} onChange={e=>patch({kind:e.target.value as Moment['kind']})}>
            {kinds.map(k=><option key={k}>{k}</option>)}
          </select>
          <input className="anilog-control" maxLength={80} aria-label="Location in title" placeholder={prompts[medium]} value={selected.location} onChange={e=>patch({location:e.target.value})}/>
        </div>
        <textarea rows={4} className="anilog-control w-full" maxLength={1000} placeholder="What do you want to remember?" aria-label="Journal text" value={selected.text} onChange={e=>patch({text:e.target.value})}/>
        <div className="moment-controls">
          <label><input type="checkbox" checked={selected.favorite} onChange={e=>patch({favorite:e.target.checked})}/> Favorite</label>
          <label><input type="checkbox" checked={selected.spoiler} onChange={e=>patch({spoiler:e.target.checked})}/> Spoiler</label>
          <small>{selected.text.length}/1000</small>
        </div>
        {removing===current?<div className="moment-controls"><button type="button" onClick={()=>{onChange(items.filter(m=>m!==selected));setCurrent('');setRemoving('');}}>Confirm removal</button>
          <button type="button" onClick={()=>setRemoving('')}>Cancel</button></div>
          :<button type="button" className="text-rose-200" onClick={()=>setRemoving(current)}>Remove entry</button>}
      </div>}
      <button type="button" className="anilog-control" disabled={items.length>=maxMoments || items.some(m=>!m.text.trim())} onClick={add}>+ Add entry</button>
      {items.length>=maxMoments && <p>All {maxMoments} slots are filled for this title.</p>}
    </div>
  </details>;
}

type Publish = (item:any,text:string,score:number,spoiler:boolean)=>Promise<void>;
function PublishReview({item,moment,publish}:{item:any;moment:Moment;publish:Publish}) {
  const [score,setScore]=useState(0);
  const [spoiler,setSpoiler]=useState(moment.spoiler);
  const [status,setStatus]=useState('');
  const busy=status==='busy';
  async function send() {
    if(busy) return;
    setStatus('busy');
    try {await publish(item,moment.text,score,spoiler);setStatus('sent');}
    catch {setStatus('failed');}
  }
  if(status==='sent') return <p role="status">Published to followers. Your draft stays private.</p>;
  if(!reviewTarget(item)) return <p>This title is private or lacks a supported catalogue link.</p>;
  return <details className="moment-box">
    <summary>Review before publishing</summary>
    <div className="p-3 space-y-3">
      <p>Followers will see the title, review text and optional score. The location stays private.</p>
      <blockquote>{moment.text}</blockquote>
      <div className="moment-controls">
        <select aria-label="Published review score" className="anilog-control" disabled={busy} value={score} onChange={e=>setScore(Number(e.target.value))}>
          <option value={0}>No score</option>
          {Array.from({length:20},(_,i)=>10-i/2).map(n=><option key={n} value={n}>{n}/10</option>)}
        </select>
        <label><input type="checkbox" disabled={busy} checked={spoiler} onChange={e=>setSpoiler(e.target.checked)}/> Spoiler</label>
      </div>
      <button type="button" className="anilog-control" disabled={busy} onClick={send}>{busy?'Publishing…':'Publish to followers'}</button>
      {status==='failed' && <p role="alert">Could not publish this review. Try again.</p>}
    </div>
  </details>;
}

export function JournalView({list,onOpen,publish}:{list:any[];onOpen:(item:any)=>void;publish:Publish}) {
  const [filter,setFilter]=useState('All');
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(24);
  const rows=useMemo(()=>list.flatMap(item=>{
    const moments=readMoments(item.moments).filter(m=>m.text.trim());
    if(typeof item.notes==='string' && item.notes.trim()) moments.push({id:'legacy',text:item.notes,location:'',kind:'Note',favorite:false,spoiler:false});
    return moments.map(moment=>({moment,item}));
  }),[list]);
  const search=query.toLocaleLowerCase().trim();
  const shown=rows.filter(({item,moment:m})=>(filter==='All'||filter===m.kind||(filter==='Favorites'&&m.favorite)) &&
    [item.title,m.location,m.text].join(' ').toLocaleLowerCase().includes(search));
  return <section className="private-journal space-y-4">
    <div className="stats-panel-heading"><h3 className="text-xl font-bold">Personal journal</h3><small>{shown.length} entries</small></div>
    <div className="moment-controls">
      <input className="anilog-control" aria-label="Search journal" placeholder="Title, quote, chapter or route" type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);}}/>
      <select className="anilog-control" aria-label="Journal category" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(24);}}>
        {['All','Favorites',...kinds].map(k=><option key={k}>{k}</option>)}
      </select>
    </div>
    {!shown.length && <p>{rows.length?'No matching entries.':'Open a title and expand Private journal to save a moment, quote or review draft.'}</p>}
    <div className="journal-cards">{shown.slice(0,limit).map(({item,moment:m})=><article className="anilog-surface" key={profileMediaId(item)+':'+m.id}>
      <button type="button" className="journal-heading" onClick={()=>onOpen(item)}>
        {item.imageUrl && <img src={item.imageUrl} loading="lazy" alt=""/>}
        <span><small>{m.favorite?'★ ':''}{mediaNames[profileMediaType(item)]} · {m.kind}</small><strong>{item.title} ↗</strong></span>
      </button>
      {m.spoiler?<details><summary>Reveal spoiler</summary><small>{m.location}</small><blockquote>{m.text}</blockquote></details>
        :<><small>{m.location}</small><blockquote>{m.text}</blockquote></>}
      {m.kind==='Review draft' && <PublishReview key={String(m.spoiler)} item={item} moment={m} publish={publish}/>}
    </article>)}</div>
    {shown.length>limit && <button className="anilog-control" onClick={()=>setLimit(limit+24)}>Show more entries</button>}
  </section>;
}
