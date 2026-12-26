import { useEffect, useRef, useState } from 'react';
import { getAuth } from 'firebase/auth';
import { getDocsFromServer, type Firestore } from 'firebase/firestore';
import { gameLibraryQuery } from '../services/game-library';
import { restorePlan, type libraryIssues } from '../services/library-care';
import { restoreMissing } from '../services/restore-library';
import { isPoster } from '../services/tile-covers';

type Change={key:string;before?:unknown;after:unknown};
const display=(value:unknown)=>value==null || value===''?'—':Array.isArray(value)?value.join(', ') || '—':String(value);
export function ChangeList({changes}:{changes:Change[]}) {
  return <dl className="my-2 space-y-1 text-xs text-gray-300">{changes.map(({key,before,after})=>
    <div key={key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2 [overflow-wrap:anywhere]">
      <dt className="capitalize text-gray-400">{key.replace(/[A-Z]/g,c=>' '+c.toLowerCase())}</dt>
      <dd>{before!==undefined && <><del>{display(before)}</del> → </>}{display(after)}</dd>
    </div>)}</dl>;
}

export function LibraryHealth({issues,steam,open}:{issues:ReturnType<typeof libraryIssues>;steam:number;open:(entry:any)=>void}) {
  const [limit,more]=useState(8);
  const count=issues.length+steam;
  return <details className="account-panel col-span-full">
    <summary className="cursor-pointer font-semibold">Library health <span className="ml-2 text-sm font-normal text-gray-300">{count?count+' to review':'No issues detected'}</span></summary>
    <p className="mt-2 text-sm text-gray-400">Checks saved titles, covers, dates, progress and possible duplicates. Steam suggestions appear after checking your Steam library.</p>
    {steam>0 && <button className="anilog-control mt-2" onClick={()=>document.getElementById('steam-matches')?.scrollIntoView({block:'center'})}>{steam} Steam matches to review</button>}
    <div className="max-h-80 overflow-y-auto divide-y divide-white/10">{issues.slice(0,limit).map(({entry,reasons})=>
      <button key={entry.id} className="stats-title-row flex-wrap" onClick={()=>open(entry)}>
        <span className="min-w-0 flex-1 break-words">{entry.title || entry.id}<small className="block text-gray-400">{entry.id}</small></span>
        <span className="text-xs text-gray-300">{reasons.join(' · ')} ↗</span>
      </button>)}
      {limit<issues.length && <button className="anilog-control" onClick={()=>more(n=>n+20)}>Show more</button>}
    </div>
  </details>;
}

type Plan=ReturnType<typeof restorePlan>;
export function RestoreBackup({db,appId,uid,library,visible=true}:{visible?:boolean;db:Firestore;appId:string;uid:string;library:any[]|null}) {
  const [review,setReview]=useState<Plan|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [limit,show]=useState(12);
  const [excluded,exclude]=useState(new Set<string>());
  const active=useRef(true);
  const paused=useRef(false);
  useEffect(()=>{if(!visible) paused.current=true;},[visible]);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
  const selected=review?.entries.filter(row=>!excluded.has(row.id)) || [];
  async function read(file:File) {
    setReview(null); setBusy(true); setMessage('Checking backup…'); show(12); exclude(new Set());
    try {
      if(file.size>32*1024*1024) throw new Error('Choose a file under 32 MB.');
      const data=JSON.parse(await file.text());
      if(!Array.isArray(data?.animeList)) throw new Error('Choose an AniLog JSON backup.');
      const games=Array.isArray(data.games) && data.games.length
        ? (await getDocsFromServer(gameLibraryQuery(db,appId,uid))).docs.map(d=>({...d.data(),id:d.id})) : [];
      const plan=restorePlan(data,[...library,...games],isPoster);
      setReview(plan);setMessage('');
    } catch(e) {
      setMessage(e instanceof SyntaxError?'This file is not valid JSON.':e instanceof Error && e.message.startsWith('Choose')?e.message:'Could not check this backup. Check your connection and file.');
    } finally {setBusy(false);}
  }
  async function apply() {
    if(!selected.length || busy) return;
    paused.current=false;
    const auth=getAuth(db.app), session=auth.currentUser;
    const guard=()=>{
      if(paused.current || !active.current || session?.uid!==uid || session.isAnonymous || auth.currentUser!==session || !navigator.onLine) throw new Error('Interrupted');
    };
    setBusy(true);setMessage('Restoring…');
    let confirmed=0;
    try {
      const added=await restoreMissing(db,appId,uid,selected,guard,(created,checked)=>{
        confirmed=created;setMessage('Checked '+checked+' of '+selected.length+' · '+created+' restored');
      });
      setMessage(added+' restored · '+(selected.length-added)+' already present.'); setReview(null);
    } catch {
      setMessage('Stopped after '+confirmed+' confirmed additions. Retry to continue safely. Existing titles will be skipped.');
    } finally {setBusy(false);}
  }
  return <details className="border-t border-white/10 pt-3">
    <summary className="cursor-pointer font-semibold">Restore from a backup</summary>
    <p className="my-3 text-sm text-gray-300">Add missing titles only. Restored entries start hidden from Stats and profiles. No activity is posted.</p>
    <p className="mb-3 text-xs text-gray-400">Includes supported progress, scores, dates, notes, hours and recognized covers. Excludes journal history, Steam links, activity, profile and settings. Review each title before applying.</p>
    <input type="file" accept=".json,application/json" aria-label="AniLog JSON backup" disabled={busy || !library}
      className="w-full min-w-0 text-xs" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file) void read(file);}}/>
    {message && <p className="my-3 text-sm" role="status">{message}</p>}
    {review && <div className="mt-3 space-y-3 text-sm">
      <p className="break-words">{review.username} · {review.date}</p>
      <p>{review.entries.length} missing · {review.duplicates} existing or duplicate · {review.unsupported} unsupported</p>
      {busy && <button className="anilog-control" type="button" onClick={()=>{paused.current=true;}}>Pause restore</button>}
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <div className="max-h-72 overflow-y-auto divide-y divide-white/10">
          {review.entries.slice(0,limit).map(({id,data})=><div className="py-2" key={id}>
            <label className="flex min-h-10 items-center gap-2 break-words"><input type="checkbox" checked={!excluded.has(id)}
              onChange={()=>exclude(prev=>{const next=new Set(prev);if(!next.delete(id)) next.add(id);return next;})}/>
              <span className="min-w-0">{data.title}<small className="block text-gray-400">{data.mediaType} · {data.status} · {id}</small></span>
            </label>
            <details><summary className="cursor-pointer text-xs text-gray-300">Fields to restore</summary>
              <ChangeList changes={Object.entries(data).map(([key,after])=>({key,after}))}/></details>
          </div>)}
          {review.entries.length>limit && <button className="anilog-control" onClick={()=>show(n=>n+30)}>Show more</button>}
        </div>
        <div className="flex flex-wrap gap-2">
          {review.entries.length>1 && <button className="anilog-control" type="button" onClick={()=>exclude(selected.length?new Set(review.entries.map(row=>row.id)):new Set())}>{selected.length?'Clear selection':'Select all'}</button>}
          <button className="anilog-control" disabled={!selected.length} onClick={apply}>Restore {selected.length} titles</button>
          <button className="anilog-control" onClick={()=>{setReview(null);setMessage('');}}>Cancel</button>
        </div>
      </fieldset>
    </div>}
  </details>;
}
