import { useState } from 'react';
import { deleteDoc, updateDoc, type QueryDocumentSnapshot } from 'firebase/firestore';
import { topicFor, type useSocialPreferences } from './useSocialPreferences';

type Controls = ReturnType<typeof useSocialPreferences>;
export function FeedControls({prefs,filter,setFilter,medium,setMedium,openSaved}:{medium:string;setMedium:(value:string)=>void;openSaved:(id:string)=>void;prefs:Controls;filter:string;setFilter:(key:string)=>void}) {
  return <section className="anilog-surface social-tools">
    <div className="social-chips" role="group" aria-label="Filter community">
      {['All','Ratings','Reviews','Posts','Watching','Saved'].map(id=><button key={id} aria-pressed={id===filter} onClick={()=>setFilter(id)}>{id==='Watching'?'Tracked series':id}</button>)}
      <select className="anilog-control feed-medium" aria-label="Filter activity by medium" value={medium} onChange={event=>setMedium(event.target.value)}>
        <option value="all">All media</option>
        <option value="anime">Anime</option>
        <option value="manga">Manga</option>
        <option value="vn">Visual novels</option>
        <option value="game">Games</option>
      </select>
    </div>
    {filter==='Saved' && <div className="social-chips">{prefs.value.saved.map(x=><button key={x.id} onClick={()=>openSaved(x.id)}>{x.label} ↗</button>)}</div>}
    <details>
      <summary>Feed preferences</summary>
      <p>Saved posts, tracked series and mutes stay on this browser. Tracking highlights matching titles in the feed and bell. Series matches use known aliases or title names.</p>
      {(['muted','quiet','watching','saved'] as const).map(list=>prefs.value[list].length>0 && <div key={list}>
        <strong>{{muted:'Muted people',quiet:'Muted series',watching:'Tracked series',saved:'Saved posts'}[list]}</strong>
        <div className="social-chips">{prefs.value[list].map(x=><button key={x.id} aria-label={'Remove '+x.label} onClick={()=>prefs.toggle(list,x)}>{x.label} ×</button>)}</div>
      </div>)}
    </details>
    {prefs.error && <p role="alert">{prefs.error}</p>}
  </section>;
}

export function PostTools({item,prefs,own}:{item:any;prefs:Controls;own:boolean}) {
  const topic = topicFor(item);
  const tracked = topic && prefs.value.watching.some(x=>x.id===topic.id);
  const saved = prefs.value.saved.some(x=>x.id===item.id);
  return <details className="post-tools">
    <summary>{saved?'★ Saved':tracked?'★ Tracking':'Post options'}</summary>
    <div className="social-chips">
      <button onClick={()=>prefs.toggle('saved',{id:item.id,label:item.animeTitle || item.username || 'Post'})}>{saved?'Unsave':'Save post'}</button>
      {topic && <button onClick={()=>prefs.toggle('watching',topic)}>{tracked?'Stop tracking':'Track'} {topic.label}</button>}
      {!own && topic && <button onClick={()=>prefs.toggle('quiet',topic)}>Mute {topic.label}</button>}
      {!own && <button onClick={()=>prefs.toggle('muted',{id:item.userId,label:item.username || 'Member'})}>Mute @{item.username}</button>}
    </div>
  </details>;
}

export const spoilerPrefix = '[Spoiler] ';
export function ReplyBody({comment,edited,own,onChange,onReply}:{edited?:string;comment:QueryDocumentSnapshot;own:boolean;onChange:(text?:string)=>void;onReply?:()=>void}) {
  const text = String(edited ?? comment.data().text ?? '');
  const hidden = text.startsWith(spoilerPrefix);
  const [mode,setMode] = useState('');
  const [value,setValue] = useState('');
  const [spoiler,setSpoiler] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const next = (spoiler?spoilerPrefix:'')+value.trim();
  async function commit() {
    if (!own || busy || (mode==='edit' && (!value.trim() || next.length>500))) return;
    setBusy(true);setError('');
    try {
      if (mode==='delete') { await deleteDoc(comment.ref);onChange(); }
      else { await updateDoc(comment.ref,{text:next});onChange(next); }
      setMode('');
    } catch { setError('Could not change this reply. Try again.'); }
    finally { setBusy(false); }
  }
  return <div className="reply-body">
    {mode==='edit' ? <>
      <textarea autoFocus aria-label="Edit reply" className="anilog-control w-full" disabled={busy} value={value} maxLength={500} onChange={e=>setValue(e.target.value)}/>
      <label><input type="checkbox" checked={spoiler} disabled={busy} onChange={e=>setSpoiler(e.target.checked)}/> Spoiler</label>
      {spoiler && <p>Older versions may display the reply in full.</p>}
      {next.length>500 && <p role="alert">Remove {next.length-500} characters for the spoiler label.</p>}
    </> : hidden ? <details key={text}><summary>Reveal spoiler</summary><p>{text.slice(spoilerPrefix.length)}</p></details> : <p>{text}</p>}
    {mode==='delete' && <p>Delete this reply permanently?</p>}
    <div className="reply-actions">
      {mode ? <>
        <button disabled={busy || (mode==='edit' && (!value.trim() || next.length>500))} onClick={commit}>{mode==='delete'?'Confirm delete':'Save'}</button>
        <button disabled={busy} onClick={()=>{setMode('');setError('');}}>Cancel</button>
      </> : own ? <>
        <button onClick={()=>{setMode('edit');setSpoiler(hidden);setValue(hidden?text.slice(spoilerPrefix.length):text);}}>Edit</button>
        <button onClick={()=>setMode('delete')}>Delete</button>
      </> : onReply && <button onClick={onReply}>Reply</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
