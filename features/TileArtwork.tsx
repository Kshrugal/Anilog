import { useState } from 'react';
import { safeArtwork } from '../services/profile-identity';

const steamAsset = /^https:\/\/(?:shared\.fastly|cdn\.cloudflare)\.steamstatic\.com\/(?:store_item_assets\/)?steam\/apps\/\d+\//;
const artKey = (src: string) => src.replace(/\/cover\/(medium|large|small)\/[bmx]+(\d+)/, '/cover/$2')
  .replace(/https:\/\/[st]\.vndb\.org\/cv(\.t)?\//, '/cv/').replace(/\/(tiny|small|medium|large|original)\.(png|jpg|webp)/,'/cover');
export function TileArtwork({ poster, wide, value, choose, device = false }: {
  poster?: string; wide?: string; value?: string; choose: (url: string) => void; device?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const options = new Map<string, { src: string; label: string }>();
  for (const [src,label] of [[poster,'Cover'],[wide,'Wide art'],[value,'Saved']] as const) {
    if (!src || failed.includes(src) || !(device ? steamAsset.test(src) : safeArtwork(src) && !src.includes('firebasestorage.googleapis.com'))) continue;
    if (!options.has(artKey(src))) options.set(artKey(src), {src,label});
  }
  const unavailable = value && failed.includes(value);
  if (!options.size || (options.size < 2 && !unavailable)) return null;
  return <details className="mb-3 rounded-xl border border-white/10 bg-white/[.035] px-3 sm:col-span-2"
    onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-3 text-sm font-semibold">Tile artwork{device && ' · This device'}</summary>
    {unavailable && <p role="status" className="mb-2 text-xs text-amber-200">Current artwork unavailable. Choose another image.</p>}
    {open && <div className="flex flex-wrap gap-3 pb-3">
      {[...options.values()].map(({src,label})=><button key={src} type="button" aria-pressed={artKey(src)===artKey(value || '')}
        className="w-20 rounded-lg border border-white/15 p-1 text-xs text-gray-300 aria-pressed:border-white aria-pressed:bg-white/15 aria-pressed:text-white"
        onClick={()=>choose(src)}>
        <img alt="" src={src} referrerPolicy="no-referrer" decoding="async" className="mb-1 aspect-[2/3] w-full rounded-md object-cover"
          onError={()=>setFailed(previous=>[...previous,src])}/>{label}
      </button>)}
    </div>}
  </details>;
}
