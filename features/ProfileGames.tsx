import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { publishExistingGames } from '../services/game-library';
import type { GameEntry } from './useGameLogs';

// Preview shares the real library, so require a deliberate action there.
const preview = import.meta.env.VITE_DEPLOY_ENV === 'preview' || import.meta.env.DEV;

export function ProfileGames({db,appId,uid,games}:{
  db:Firestore;appId:string;uid:string;games:GameEntry[];
}) {
  const ids=useMemo(()=>games.filter(game=>!game.hiddenFromStats && !game.linkedVnId && !game.shareOnProfile)
    .map(game=>game.id),[games]);
  const running=useRef(false);
  const attempted=useRef(new Set<string>());
  const [state,setState]=useState<'idle'|'saving'|'failed'>('idle');
  const sync=useCallback(async()=>{
    if (running.current || !ids.length) return;
    attempted.current=new Set(ids);
    running.current=true;
    setState('saving');
    try {
      await publishExistingGames(db,appId,uid,ids);
      setState('idle');
    } catch {
      setState('failed');
    } finally {
      running.current=false;
    }
  },[db,appId,uid,ids]);
  useEffect(()=>{
    if (!ids.length) attempted.current.clear();
    else if (!preview && state==='idle' && ids.some(id=>!attempted.current.has(id))) void sync();
  },[state,sync,ids]);
  if (!ids.length) return null;
  if (state==='saving') return <p role="status" className="mb-4 text-sm text-gray-300">Updating game visibility…</p>;
  if (!preview && state!=='failed') return null;
  return <div role="status" className="anilog-surface mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 text-sm">
    <p className="min-w-0 flex-1 basis-64">{state==='failed'?'Some games could not be updated. ':''}
      {preview?'Preview shares your live account. ':''}Apply your library visibility to {ids.length} older {ids.length===1?'game':'games'}, including previously unshared games. Hidden titles stay hidden.</p>
    <button type="button" className="anilog-control" onClick={()=>void sync()}>{state==='failed'?'Retry':'Update existing games'}</button>
  </div>;
}
