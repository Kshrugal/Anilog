import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDocsFromServer, runTransaction, type Firestore } from 'firebase/firestore';
import { appId, auth, normalizeTitle } from '../App';
import { getAniListUserLists, type AniListImportScope } from '../services/anilist';
import { importChanges, planImport, importPayload } from '../services/tracking';
import { ChangeList } from './LibraryCare';

type Row = Record<string, unknown>;
type Preview = Awaited<ReturnType<typeof getAniListUserLists>>;
type Checkpoint = { name:string; scope:AniListImportScope; updateExisting:boolean; count:number };
type Props = {
  active?: boolean;
  db: Firestore;
  userId: string;
  myList: Row[];
  onImported?: (items: Row[]) => void;
  showToast: (message:string, type:'success'|'error') => void;
};

const aniListImportOptions = [
  ['anime', 'Anime only'],
  ['manga', 'Manga only'],
  ['both', 'Both'],
] as const;

export function AniListImportPanel({ active=true, db, userId, myList, onImported = undefined, showToast }: Props) {
  const storageKey = `anilog:anilist-import:${userId}`;
  const [anilistUsername, setAniListUsername] = useState(() => {
    try { return localStorage.getItem(storageKey) || ''; } catch { return ''; }
  });
  const checkpointKey=storageKey+':pending';
  const [pending,setPending]=useState<Checkpoint|null>(()=>{
    try {
      const saved=JSON.parse(localStorage.getItem(checkpointKey)||'null');
      return saved && ['anime','manga','both'].includes(saved.scope) && typeof saved.name==='string' && Number.isSafeInteger(saved.count) ? saved : null;
    } catch {return null;}
  });
  const [scope, setScope] = useState<AniListImportScope>(pending?.scope || 'anime');
  const [processed,setProcessed]=useState(0);
  const [reviewLimit,setReviewLimit]=useState(15);
  const [reviewFilter,setReviewFilter]=useState('changes');
  const progressRef=useRef(false);
  useEffect(()=>()=>{progressRef.current=false;},[active,userId]);
  const checkpoint=(value:Checkpoint|null)=>{
    setPending(value);
    try { if(value) localStorage.setItem(checkpointKey,JSON.stringify(value)); else localStorage.removeItem(checkpointKey); } catch { /* Recovery remains available in memory. */ }
  };
  const [preview, setPreview] = useState<Preview|null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [error, setError] = useState("");
  const [lastImport, setLastImport] = useState<{username:string;imported:number;skipped:number}|null>(null);

  const [freshList, setFreshList] = useState<Row[]|null>(null);
  const baseline=freshList || myList;
  const importPlan = useMemo(() => planImport(preview?.entries || [], baseline, updateExisting, normalizeTitle), [preview, baseline, updateExisting]);
  const importableEntries = useMemo(() => importPlan.filter(item => item.importable), [importPlan]);
  const reviewRows=useMemo(()=>importPlan.filter(item=>reviewFilter==='changes'?item.importable:reviewFilter==='skips'?!item.importable:item.reason===reviewFilter),[importPlan,reviewFilter]);
  const mangaCount = preview?.entries.filter(entry => entry.mediaType === 'manga').length || 0;

  const statusCounts = useMemo(() => {
    if (!preview) return {};
    return preview.entries.reduce((counts, entry) => {
      counts[entry.status] = (counts[entry.status] || 0) + 1;
      return counts;
    }, {});
  }, [preview]);

  const loadPreview = async (event,source=anilistUsername,requestedScope=scope) => {
    event?.preventDefault();
    const cleanName = source.trim();
    if (!cleanName) return;
    setReviewLimit(15); setReviewFilter("changes");
    setLoadingPreview(true);
    setError("");
    setPreview(null);
    setLastImport(null);
    try {
      const result = await getAniListUserLists(cleanName, requestedScope);
      if (!result.user) throw new Error("AniList user not found or the selected lists are private.");
      const current = await getDocsFromServer(collection(db, `artifacts/${appId}/public/data/users/${userId}/animeList`));
      setFreshList(current.docs.map(entry => ({ ...entry.data(), id: entry.id })));
      setPreview(result);
      try { localStorage.setItem(storageKey, cleanName); } catch { /* Import still works without browser storage. */ }
    } catch (importError) {
      console.error("AniList preview failed", importError);
      setError(importError.message || "Could not load that AniList account. Make sure the username and list are public.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const importList = async () => {
    if (!preview || importing || progressRef.current || !importableEntries.length) return;
    progressRef.current=true;
    setImporting(true);
    setProcessed(0);
    setError('');
    const imported=[];
    const name=preview.user.name;
    const session=auth?.currentUser;
    const guard=()=>{
      if(!progressRef.current || !session || session.uid!==userId || auth.currentUser!==session || session.isAnonymous) throw new Error('Account changed');
    };
    try {
      guard();
      const path=`artifacts/${appId}/public/data/users/${userId}/animeList`;
      const current=await getDocsFromServer(collection(db,path));
      guard();
      const currentList=current.docs.map(entry=>({...entry.data(),id:entry.id}));
      const plan=planImport(preview.entries,currentList,updateExisting,normalizeTitle);
      setFreshList(currentList);
      if(plan.some((row,i)=>row.reason!==importPlan[i]?.reason || (row.importable &&
        JSON.stringify(row.changes)!==JSON.stringify(importPlan[i]?.changes)))) {
        setError('Your library changed. Review the refreshed preview before importing.');
        return;
      }
      const targets=plan.filter(row=>row.importable);
      checkpoint({name,scope,count:0,updateExisting});
      for(const {entry,reason,changes} of targets) {
        guard();
        const entryRef=doc(db,path,String(entry.kitsuId));
        const saved=await runTransaction(db,async transaction=>{
          const snapshot=await transaction.get(entryRef);
          guard();
          const existing=snapshot.exists()?snapshot.data():undefined;
          if(existing && !updateExisting) return null;
          if(Boolean(existing)!==(reason==='Update exact ID') ||
            JSON.stringify(importChanges(entry,existing))!==JSON.stringify(changes)) throw new Error('Review changed');
          const payload=importPayload(entry,existing);
          transaction.set(entryRef,payload,{merge:true});
          return {...existing,...payload,id:entryRef.id};
        });
        if(saved) imported.push(saved);
        guard();
        setProcessed(n=>n+1);
        checkpoint({name,scope,count:imported.length,updateExisting});
      }
      guard();
      checkpoint(null);
      onImported?.(imported);
      setLastImport({username:name,imported:imported.length,skipped:preview.entries.length-imported.length});
      showToast(`Imported ${imported.length} AniList entries.`,'success');
      setPreview(null);
    } catch {
      setPreview(null);
      setError(`Import paused. ${imported.length} confirmed this run. Review again to continue. Unchanged entries will be skipped.`);
    } finally {
      progressRef.current=false;
      setImporting(false);
    }
  };

  return (
    <section className="account-panel">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3>Import from AniList</h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-gray-400">Review additions and existing matches. Updates are optional. Imports never post activity.</p>
        </div>
      </div>

      {pending && !importing && !preview && <div className="space-y-2 text-sm text-gray-300">
        <p>Interrupted import · {pending.name} · {pending.scope} · {pending.count} confirmed</p>
        <div className="flex flex-wrap gap-2"><button className="anilog-control" disabled={loadingPreview} onClick={()=>{
          setScope(pending.scope);setAniListUsername(pending.name);setUpdateExisting(pending.updateExisting===true);
          void loadPreview(null,pending.name,pending.scope);
        }}>Resume review</button>
        <button className="anilog-control" disabled={loadingPreview} onClick={()=>checkpoint(null)}>Dismiss</button></div>
      </div>}
      <div role="group" aria-label="AniList lists to import" className="anilog-segments max-w-full">
        {aniListImportOptions.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={scope === value} disabled={loadingPreview || importing} className="disabled:opacity-60"
            onClick={() => {
              if (scope === value) return;
              setScope(value);
              setPreview(null);
              setLastImport(null);
              setError('');
            }}>{label}</button>
        ))}
      </div>

      <form onSubmit={loadPreview} className="account-form">
        <input
          type="text"
          aria-label="AniList username"
          value={anilistUsername}
          disabled={loadingPreview || importing}
          onChange={event => { setAniListUsername(event.target.value); setPreview(null); setLastImport(null); setError(''); }}
          placeholder="AniList username"
          className="anilog-control"
        />
        <button type="submit" disabled={importing || loadingPreview || !anilistUsername.trim()} className="anilog-control">
          {loadingPreview ? "Checking…" : "Review Import"}
        </button>
      </form>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}
      {lastImport && !preview && (
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-200 sm:flex-row sm:items-center sm:justify-between">
          <span><strong>{lastImport.imported}</strong> entries imported from {lastImport.username}.</span>
          <span className="text-xs text-emerald-300/70">{lastImport.skipped} entries skipped</span>
        </div>
      )}

      {preview && (
        <div className="mt-6 rounded-2xl border border-white/10 bg-black/30 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-black text-white">
                {preview.user.name}
                {scope !== 'manga' && ` · ${preview.entries.length - mangaCount} anime`}
                {scope !== 'anime' && ` · ${mangaCount} manga`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(statusCounts).map(([status, count]) => (
                  <span key={status} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-bold uppercase text-gray-300">{status}: {String(count)}</span>
                ))}
              </div>
            </div>
            <a href={preview.user.siteUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-blue-400 hover:text-blue-300">View on AniList ↗</a>
          </div>

          {preview.entries.length === 0 && <p className="mt-4 text-sm text-gray-400">No public entries found in the selected lists.</p>}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/5 p-4">
            <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-300">
              <input type="checkbox" checked={updateExisting} disabled={importing} onChange={event => setUpdateExisting(event.target.checked)} className="h-4 w-4 accent-blue-500" />
              Update matching IDs · keep covers, notes and settings
            </label>
            <span className="whitespace-nowrap text-xs text-gray-500">{preview.entries.length - importableEntries.length} skipped</span>
          </div>

          <div className="mt-4 space-y-2">
            <select className="anilog-control w-full" aria-label="Review AniList changes" value={reviewFilter} onChange={e=>{setReviewFilter(e.target.value);setReviewLimit(15);}}>
              {[['changes','All changes'],['Add','New titles'],['Update exact ID','Updates'],['skips','Skipped']].map(([value,label])=>
                <option key={value} value={value}>{label} ({importPlan.filter(item=>value==='changes'?item.importable:value==='skips'?!item.importable:item.reason===value).length})</option>)}
            </select>
            <div className="max-h-80 overflow-y-auto divide-y divide-white/10">
              {reviewRows.slice(0,reviewLimit).map(({entry,reason,changes,importable},i)=>
                <details className="py-2 text-sm break-words" key={entry.kitsuId+'-'+i+reason}>
                  <summary className="cursor-pointer py-1">{entry.title} <small className="text-gray-400">{entry.mediaType} · {reason}</small></summary>
                  {importable && <ChangeList changes={changes}/>}
                </details>)}
              {!reviewRows.length && <p className="text-sm text-gray-400">Nothing in this group.</p>}
              {reviewRows.length>reviewLimit && <button className="anilog-control" onClick={()=>setReviewLimit(n=>n+30)}>Show more</button>}
            </div>
          </div>
          {importing && <button className="anilog-control mt-3" type="button" onClick={()=>{progressRef.current=false;}}>Pause import</button>}
          <button onClick={importList} disabled={importing || importableEntries.length === 0} className="anilog-control mt-4 w-full font-bold disabled:opacity-50">
            {importing ? `Importing ${processed} / ${importableEntries.length}…` : `Import ${importableEntries.length} ${importableEntries.length === 1 ? 'Entry' : 'Entries'}`}
          </button>
        </div>
      )}
    </section>
  );
}
