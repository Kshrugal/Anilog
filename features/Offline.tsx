import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type Auth } from 'firebase/auth';
import { CloudOff, Download, Wifi } from 'lucide-react';
import { browsingCopy, forgetCopy, offlineRows, prepareShell, readCopy, storeCopy, type Copy } from '../services/offline';
import { profileSearch } from '../services/profile';

function Reader({copy}:{copy:Copy|null}) {
  const [term,search]=useState('');
  const [medium,setMedium]=useState('');
  const [status,setStatus]=useState('');
  const [limit,show]=useState(48);
  const items=useMemo(()=>{
    const needle=profileSearch(term);
    return copy?.rows.filter(e=>(!medium || medium===e.medium) && (!status || e.status===status)
      && (!needle || profileSearch(e.title).includes(needle))) || [];
  },[copy,term,medium,status]);
  if (!copy) return <p className="text-sm text-gray-300">No offline copy available for this account. When connected, open Home → Customize → Offline library to save one.</p>;
  return <div className="space-y-4">
    <p className="text-sm text-gray-400">{copy.saved?'Saved '+new Date(copy.saved).toLocaleString():'Loaded in this tab'} · Read only</p>
    <div className="grid gap-2 sm:grid-cols-3">
      <input type="search" className="anilog-control min-w-0" placeholder="Search titles" aria-label="Search offline titles" value={term} onChange={e=>{search(e.target.value);show(48);}}/>
      {[[medium,setMedium,'medium'],[status,setStatus,'status']].map(([value,set,field]:[string,(v:string)=>void,string])=>
        <select key={field} className="anilog-control min-w-0" aria-label={'Offline '+field} value={value} onChange={e=>{set(e.target.value);show(48);}}>
          <option value="">{field==='medium'?'All media':'All statuses'}</option>
          {[...new Set(copy.rows.map(r=>r[field] as string))].map(s=><option key={s}>{s}</option>)}
        </select>)}
    </div>
    <p className="text-xs text-gray-400" role="status">{items.length} of {copy.rows.length} titles</p>
    <ul className="divide-y divide-white/10">{items.slice(0,limit).map((e,i)=>
      <li className="flex items-center justify-between gap-3 py-3 text-sm" key={i}>
        <span className="min-w-0 [overflow-wrap:anywhere]"><strong className="text-white">{e.title}</strong>
          <span className="mt-1 block text-xs text-gray-400">{e.medium} · {e.status} · {e.progress}</span></span>
        {e.score>0 && <span className="shrink-0 text-gray-200">{e.score}/10</span>}
      </li>)}</ul>
    {items.length>limit && <button className="anilog-control" onClick={()=>show(limit+48)}>More titles</button>}
  </div>;
}

export function OfflineSettings({uid,library,games,ready}:{uid:string;library:any[];games:any[];ready:boolean}) {
  const [copy,set]=useState(()=>readCopy(uid));
  const [busy,wait]=useState(false);
  const [message,notify]=useState('');
  const live=useRef(false);
  useEffect(()=>{ live.current=true;return ()=>{live.current=false;}; },[]);
  async function save() {
    if (!navigator.onLine || !ready) {notify('Wait for a connection and a complete library.');return;}
    notify(''); wait(true);
    try {
      await prepareShell();
      if (live.current) set(storeCopy(uid,[...library,...games]));
    } catch { notify('Could not save. Check your connection, browser permissions and free space.'); }
    finally { wait(false); }
  }
  return <section className="border-t border-white/10 pt-3 text-sm space-y-2">
    <h4 className="font-bold">Offline library</h4>
    <p>Save a read-only copy of titles, progress, status and scores on this browser. Use a personal device. Hidden titles, notes and journals stay out. Sign out to clear your copy.</p>
    {copy && <p>{copy.rows.length} titles · {new Date(copy.saved).toLocaleString()} · Refresh manually after changes.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className="anilog-control" disabled={busy||!ready} onClick={save}><Download size={15}/>{busy?'Saving…':copy?'Refresh copy':'Save offline'}</button>
      {copy && <button type="button" disabled={busy} className="anilog-control" onClick={()=>{
        try { forgetCopy(uid);set(null);notify('Copy removed.'); } catch { notify('Could not clear browser storage.'); }
      }}>Remove copy</button>}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}

export function ConnectionNotice({uid,library,games}:{uid:string;library:any[]|null;games:any[]|null}) {
  const recentGames=useRef<{uid:string;rows:Copy['rows']}|null>(null);
  useEffect(()=>{
    if (recentGames.current?.uid !== uid) recentGames.current=null;
    if (uid && games) recentGames.current={uid,rows:offlineRows(games)};
  },[uid,games]);
  const [state,set]=useState(navigator.onLine?'':'offline');
  const ref=useRef<HTMLDialogElement>(null);
  const [copy,show]=useState<Copy|null>(null);
  useEffect(()=>{
    let timer:number;
    function offline(){clearTimeout(timer);set('offline');}
    function online(){set('online');clearTimeout(timer);timer=window.setTimeout(()=>set(''),4500);}
    window.addEventListener('online',online);
    window.addEventListener('offline',offline);
    return ()=>{clearTimeout(timer);window.removeEventListener('online',online);window.removeEventListener('offline',offline);};
  },[]);
  return <>
    {state && <div role="status" className="anilog-surface mb-4 flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm text-gray-200">
      {state==='online'?<><Wifi size={17}/>Back online · Reconnecting to AniLog…</>:<>
        <CloudOff size={17}/>Offline · Wait to save or sync changes.
        {uid && <button className="anilog-control" onClick={()=>{
          show(browsingCopy(library,recentGames.current?.uid===uid?recentGames.current.rows:null,readCopy(uid)));ref.current?.showModal();
        }}>Browse offline</button>}
      </>}
    </div>}
    <dialog className="m-auto max-h-[85dvh] w-[94vw] max-w-2xl rounded-2xl border border-white/10 bg-[#101218] p-5 text-white backdrop:bg-black/70"
      ref={ref} aria-label="Offline library" onClose={()=>show(null)}>
      <div className="mb-4 flex items-center justify-between"><h2 className="font-bold">Offline library</h2><button className="anilog-control" onClick={()=>ref.current.close()}>Close</button></div>
      <Reader copy={copy}/>
    </dialog>
  </>;
}

export function OfflineStart({auth}:{auth?:Auth}) {
  const [uid,set]=useState<string|null>(auth?null:'');
  useEffect(()=>{
    const reload=()=>window.location.reload();
    const stop=auth?onAuthStateChanged(auth,user=>set(user && !user.isAnonymous?user.uid:''),()=>set('')):()=>{};
    window.addEventListener('online',reload);
    return ()=>{stop();window.removeEventListener('online',reload);};
  },[auth]);
  return <main className="mx-auto max-w-3xl space-y-5 px-4 py-10 text-white">
    <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-black">AniLog · Offline</h1>
      <button className="anilog-control" onClick={()=>window.location.reload()}>Reconnect</button></header>
    {uid===null?<p>Opening library…</p>:<Reader key={uid} copy={readCopy(uid)}/>}
  </main>;
}
