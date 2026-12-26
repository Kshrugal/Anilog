import { profileEntry, profileProgress } from './profile';

const key=(uid:string)=>'anilog:offline:v1:'+uid;
const formats={anime:'Anime',manga:'Manga',vn:'Visual novel',game:'Game'};
export function offlineRows(items:Record<string,any>[]) {
  return items.filter(item=>!item.linkedVnId && !item.hiddenFromStats).map(item=>{
    const e=profileEntry(item);
    return {
      title:String(e.title || 'Untitled').slice(0,300),
      medium:formats[e.mediaType],
      status:({watching:'In progress',playing:'In progress',replaying:'In progress',planned:'Planned',completed:'Completed',paused:'Paused',dropped:'Dropped'})[e.status] || 'Other',
      progress:profileProgress(e),
      score:e.score>0 && e.score<=10 ? Number(e.score) : 0,
    };
  }).sort((a,b)=>a.title.localeCompare(b.title));
}

export type Copy={saved:number;rows:ReturnType<typeof offlineRows>};
export function readCopy(uid:string):Copy|null {
  try {
    const data=JSON.parse(localStorage.getItem(key(uid)) || 'null');
    if (uid && Number.isFinite(data?.saved) && Array.isArray(data.rows) && data.rows.every(r=>
      r && ['title','medium','status','progress'].every(k=>typeof r[k]==='string') && Number.isFinite(r.score))) return data;
  } catch { /* Storage can be unavailable or cleared. */ }
  return null;
}
// null means no confirmed snapshot in this tab. An empty list is an intentional
// result and must never resurrect games from an older saved copy.
export function browsingCopy(library: any[] | null, games: Copy['rows'] | null, saved: Copy | null): Copy | null {
  if (!library && !games) return saved;
  const media = library ? offlineRows(library) : saved?.rows.filter(row=>row.medium !== 'Game') || [];
  const gameRows = games ?? saved?.rows.filter(row=>row.medium === 'Game') ?? [];
  const fromDisk = (!library || !games) && saved;
  return { saved:fromDisk ? saved.saved : 0, rows:[...media,...gameRows].sort((a,b)=>a.title.localeCompare(b.title)) };
}

export function forgetCopy(uid:string) { localStorage.removeItem(key(uid)); }
export function storeCopy(uid:string,items:Record<string,any>[]) {
  if (!uid) throw Error('No account');
  const data={saved:Date.now(),rows:offlineRows(items)};
  localStorage.setItem(key(uid),JSON.stringify(data));
  return data;
}

// Save the public startup bundle only. No Firebase, Steam, social or image responses.
export async function prepareShell() {
  const registration=await navigator.serviceWorker.register('/offline-worker.js');
  const worker=registration.installing || registration.waiting || registration.active;
  if (!worker) throw Error('No worker');
  let timer:number;
  try {
    await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{
      timer=window.setTimeout(()=>reject(Error('Worker unavailable')),15000);
    })]);
  } finally { window.clearTimeout(timer); }
  const response=await fetch('/',{cache:'no-cache',credentials:'omit',signal:AbortSignal.timeout(15000)});
  if (!response.ok || response.redirected) throw Error('Shell unavailable');
  const html=await response.text();
  const files=[...new Set(Array.from(html.matchAll(/(?:src|href)="(\/assets\/[\w-]+\.(?:js|css))"/g),m=>m[1]))];
  if (!files.some(path=>path.startsWith('/assets/index-') && path.endsWith('.js'))) throw Error('Build unavailable');
  const cache=await caches.open('anilog-shell-v1');
  await Promise.all(files.map(async path=>{
    if (await cache.match(path)) return;
    const asset=await fetch(path,{cache:'force-cache',credentials:'omit',signal:AbortSignal.timeout(15000)});
    if (!asset.ok || asset.redirected || !/javascript|text\/css/i.test(asset.headers.get('content-type')||'')) throw Error('Asset unavailable');
    await cache.put(path,asset);
  }));
  const fallback=html.replace('<html ','<html data-anilog-offline ').replace(/<link [^>]*href="https:[^>]+>/g,'');
  await cache.put('/offline-shell',new Response(fallback,{headers:{'Content-Type':'text/html; charset=utf-8'}}));
  for (const request of await cache.keys()) {
    const path=new URL(request.url).pathname;
    if (path.startsWith('/assets/') && !files.includes(path)) await cache.delete(request);
  }
}
