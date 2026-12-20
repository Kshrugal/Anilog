import { useMemo, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { Gamepad2 } from 'lucide-react';
import { setGameVisibility } from '../services/game-library';
import { gameTime } from '../services/profile';
import type { GameEntry } from './useGameLogs';

export function ProfileGames({db,appId,uid,games,publicLibrary}:{
  db:Firestore;appId:string;uid:string;games:GameEntry[];publicLibrary:boolean;
}) {
  const eligible=useMemo(()=>games.filter(game=>!game.hiddenFromStats && !game.linkedVnId)
    .sort((a,b)=>a.title.localeCompare(b.title)),[games]);
  const [draft,setDraft]=useState(new Map<string,{share:boolean;updatedAt:number}>());
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [search,setSearch]=useState('');
  const shared=eligible.filter(game=>game.shareOnProfile).length;
  const visible=eligible.filter(game=>game.title.toLowerCase().includes(search.trim().toLowerCase()));
  function edit(rows:GameEntry[],share:boolean) {
    const next=new Map(draft);
    for (const game of rows) {
      if (share===Boolean(game.shareOnProfile)) next.delete(game.id);
      else next.set(game.id,{share,updatedAt:game.updatedAt});
    }
    setMessage('');
    setDraft(next);
  }
  async function save() {
    setBusy(true);
    setMessage('');
    try {
      await setGameVisibility(db,appId,uid,Array.from(draft,([id,value])=>({id,...value})));
      setMessage('Game sharing updated. No activity was posted.');
    } catch {
      setMessage('Some changes could not be saved. Check the current selection and try again.');
    } finally {
      setDraft(new Map());
      setBusy(false);
    }
  }
  if (!eligible.length) return null;
  return <details className="discover-filters anilog-surface">
    <summary><Gamepad2 size={16}/>Games on profile · {shared} of {eligible.length}</summary>
    <p>Checked games count toward your profile, Stats and Compare. {publicLibrary?'Anyone can view these games.':'Your library privacy settings still apply.'} Notes, moments and Steam account details stay private.</p>
    <fieldset disabled={busy} className="space-y-3 pb-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" className="anilog-control min-w-0 flex-1" aria-label="Find games to share" placeholder="Find a game" value={search} onChange={e=>setSearch(e.target.value)}/>
        <button type="button" className="anilog-control" onClick={()=>edit(visible,true)}>Select {search.trim()?'matches':'all'}</button>
        <button type="button" className="anilog-control" onClick={()=>edit(visible,false)}>Clear {search.trim()?'matches':'all'}</button>
      </div>
      <ul className="max-h-64 overflow-y-auto divide-y divide-white/10">
        {visible.map(game=><li key={game.id}><label className="flex items-center gap-3">
          <input type="checkbox" checked={draft.get(game.id)?.share ?? Boolean(game.shareOnProfile)} onChange={e=>edit([game],e.target.checked)}/>
          <span className="flex-1 break-words">{game.title}</span>
          <span className="text-gray-400">{gameTime(game.playtimeMinutes)}</span>
        </label></li>)}
        {!visible.length && <li>No matching games.</li>}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="anilog-control" disabled={!draft.size} onClick={()=>void save()}>{busy?'Saving…':draft.size?'Save changes ('+draft.size+')':'Save changes'}</button>
        {draft.size>0 && <button type="button" className="anilog-control" onClick={()=>setDraft(new Map())}>Cancel</button>}
      </div>
    </fieldset>
    {message && <p role="status">{message}</p>}
  </details>;
}
