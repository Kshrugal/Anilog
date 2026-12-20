import {useState} from 'react';
import {captionText,media,parseCaption,roles,type Caption} from '../services/character-caption';
import {familyFor,normalizeIdentity,titleFallback} from '../services/franchises';
import {showcaseUrl,type ShowcaseItem} from '../services/profile-identity';
import './moments.css';

export function CharacterCaption({item,save}:{item:ShowcaseItem;save:(title:string)=>void}) {
  const data=parseCaption(item.title);
  const [error,setError]=useState(false);
  function update(change:Partial<Caption>) {
    const next = captionText({...data,...change});
    setError(next.length>200);
    if(next.length<=200) save(next);
  }
  return <details className="character-edit">
    <summary>{data.medium?'Edit public caption · '+data.medium:'Add public caption'}</summary>
    <div className="space-y-2 py-2">
      <div className="moment-controls">
        <select aria-label={'Medium for '+data.name} className="anilog-control" value={data.medium} onChange={e=>update({medium:e.target.value})}>
          <option value="">Medium</option>{media.map(m=><option key={m}>{m}</option>)}
        </select>
        <select aria-label={'Role for '+data.name} className="anilog-control" value={data.role} onChange={e=>update({role:e.target.value})}>
          <option value="">No role</option>{roles.map(r=><option key={r}>{r}</option>)}
        </select>
      </div>
      <input aria-label={'Series for '+data.name} className="anilog-control w-full" placeholder="Series or title" value={data.work} onChange={e=>update({work:e.target.value})}/>
      <input aria-label={'Why you like '+data.name} className="anilog-control w-full" placeholder="Why they stand out" value={data.reason} onChange={e=>update({reason:e.target.value})}/>
      <p className="pie-muted">{item.title.length}/200 including name · Visible on your profile</p>
      {error && <p role="alert">Shorten the caption to fit.</p>}
      {data.medium && <button type="button" className="pie-text-action" onClick={()=>{save(data.name);setError(false);}}>Clear caption</button>}
    </div>
  </details>;
}

export function CharacterCards({items,compare}:{items:ShowcaseItem[];compare?:ShowcaseItem[]}) {
  const [medium,setMedium]=useState('');
  const [role,setRole]=useState('');
  const [shared,setShared]=useState(false);
  const cards=items.map((item,index)=>({...parseCaption(item.title),item,rank:index+1,
    other:(compare || []).findIndex(other=>other.id===item.id)+1}));
  const inCommon=cards.filter(c=>c.other);
  const available=cards.filter(c=>(!medium || medium===c.medium) && (!role || role===c.role) && (!shared || !!c.other));
  const series=new Map<string,{name:string;count:number}>();
  for (const c of cards) if(c.work.trim()) {
    const name=familyFor([c.work])?.name || titleFallback(c.work);
    const key=normalizeIdentity(name);
    if(key) series.set(key,{name,count:(series.get(key)?.count || 0)+1});
  }
  const frequent=[...series.values()].filter(g=>g.count>1).sort((a,b)=>b.count-a.count);
  return <section className="character-cards space-y-3">
    <h2>Favorite characters</h2>
    {frequent.length>0 && <p>Most represented · {frequent.map(g=>g.name+' × '+g.count).join(' · ')}</p>}
    <div className="moment-controls">
      {cards.some(c=>c.medium) && <select className="anilog-control" aria-label="Character medium" value={medium} onChange={e=>setMedium(e.target.value)}>
        <option value="">All media</option>{media.filter(m=>cards.some(c=>c.medium===m)).map(m=><option key={m}>{m}</option>)}
      </select>}
      {cards.some(c=>c.role) && <select className="anilog-control" aria-label="Character role" value={role} onChange={e=>setRole(e.target.value)}>
        <option value="">All roles</option>{roles.filter(r=>cards.some(c=>c.role===r)).map(r=><option key={r}>{r}</option>)}
      </select>}
      {!!compare?.length && <button type="button" className="anilog-control" aria-pressed={shared} disabled={!inCommon.length} onClick={()=>setShared(!shared)}>In common · {inCommon.length}</button>}
    </div>
    {!available.length && <button type="button" className="anilog-control" onClick={()=>{setMedium('');setRole('');setShared(false);}}>No matches · Clear filters</button>}
    <div className="character-grid">{available.map(c=><article key={c.item.id}>
      <a href={showcaseUrl(c.item)} rel="noopener noreferrer" target="_blank">
        <div><img key={c.item.imageUrl} src={c.item.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/><span aria-hidden="true">{Array.from(c.name)[0]}</span><b>#{c.rank}</b></div>
        <strong>{c.name}</strong>
      </a>
      {c.other>0 && <small>Ranked #{c.other} by you</small>}
      <small>{[c.medium,c.role].filter(Boolean).join(' · ')}</small>
      {c.work && <p>{c.work}</p>}
      {c.reason && <details><summary>Why this pick</summary><p>{c.reason}</p></details>}
    </article>)}</div>
  </section>;
}
