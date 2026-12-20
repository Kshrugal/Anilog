import { useState } from 'react';
import { coverKey, isPoster, otherCovers, type CoverTitle } from '../services/tile-covers';

export function TileArtwork({ poster, value, choose, ...title }:CoverTitle & {
  poster?:string; value?:string; choose:(url:string)=>void;
}) {
  const [open,setOpen]=useState(false);
  const [extra,setExtra]=useState<string[] | null>(null);
  const [error,setError]=useState(false);
  const [failed,setFailed]=useState<string[]>([]);
  const [pending,setPending]=useState(false);
  async function load() {
    if (extra || pending) return;
    setPending(true); setError(false);
    try { setExtra(await otherCovers(title)); }
    catch { setError(true); }
    finally { setPending(false); }
  }
  const choices=new Map<string,string>();
  for (const url of [poster,...(extra || []),value]) {
    if (url && isPoster(url) && !failed.includes(url) && !choices.has(coverKey(url))) choices.set(coverKey(url),url);
  }
  return <details className="mb-3 rounded-xl border border-white/10 bg-white/[.035] px-3"
    onToggle={event=>{const show=event.currentTarget.open;setOpen(show);if(show) void load();}}>
    <summary className="cursor-pointer py-3 text-sm font-semibold">Tile artwork</summary>
    {open && <div className="space-y-2 pb-3 text-xs text-gray-300">
      {pending && <p role="status">Checking alternate covers…</p>}
      {error && <p role="alert">Couldn’t load more covers. <button type="button" className="underline" onClick={load}>Retry</button></p>}
      {extra && choices.size<2 && <p>No other portrait covers found for this title.</p>}
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(84px,1fr))]">
        {[...choices].map(([key,src],i)=>{
          const selected=key===coverKey(value || '');
          return <button key={key} type="button" aria-pressed={selected} aria-label={'Use cover '+(i+1)}
            className="rounded-lg border border-white/15 p-1 aria-pressed:border-white aria-pressed:bg-white/15 aria-pressed:text-white"
            onClick={()=>choose(src)}>
            <img alt="" src={src} referrerPolicy="no-referrer" decoding="async" loading="lazy"
              className="mb-1 aspect-[2/3] w-full rounded-md object-cover"
              onLoad={e=>{if(e.currentTarget.naturalWidth>=e.currentTarget.naturalHeight)setFailed(old=>[...old,src]);}}
              onError={()=>setFailed(old=>[...old,src])}/>
            {selected?'Selected':src===poster?'Default':'Cover '+(i+1)}
          </button>;
        })}
      </div>
    </div>}
  </details>;
}
