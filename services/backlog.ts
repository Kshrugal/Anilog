import { exactTime, statusOf, timeFor, type LibraryEntry } from './analytics';
import { rankPicks, timeOf } from './discovery';
import { cachedCatalogue } from './franchise-catalogue';
import { mediaKey, resolveMemberships, type Catalogue } from './franchises';
import { gameTitle } from './game-catalogue';
import { profileEntry, profileProgress } from './profile';

const eligible = (item:LibraryEntry)=>!item.hiddenFromStats && !item.linkedVnId;
function lookup(catalogue:Catalogue) {
  const nodes=new Map(Object.entries(catalogue));
  for (const node of Object.values(catalogue)) for (const alias of node.aliases || []) nodes.set(alias,node);
  return nodes;
}

function describe(entries:LibraryEntry[], nodes:ReturnType<typeof lookup>) {
  const catalogue:Catalogue={};
  const normalized = entries.map(raw=>{
    const e=profileEntry(raw);
    const game=e.mediaType==='game' ? gameTitle(e.kitsuId,e.title) : {};
    const node=nodes.get(mediaKey(e));
    if (node) catalogue[node.key]=node;
    return {...game,...e,imageUrl:e.imageUrl || ('imageUrl' in game ? game.imageUrl : ''),status:statusOf(e),raw,node};
  });
  const groups=resolveMemberships(normalized,catalogue);
  return normalized.map(e=>{
    const group=groups[e.kitsuId];
    return {...e,franchise:e.franchise || (group?.franchise!=='Untitled' ? group?.franchise : ''),
      developers:e.node?.developers || e.raw.developers,authors:group?.creators};
  });
}

export function cataloguePicks(library:LibraryEntry[], candidates:LibraryEntry[], catalogue=cachedCatalogue()) {
  if (!library.length || !candidates.length) return [];
  const nodes=lookup(catalogue);
  const identity=(item:LibraryEntry)=>{
    const key=mediaKey(profileEntry(item));
    return nodes.get(key)?.key || key;
  };
  const saved=new Set(library.map(identity));
  const fresh=candidates.filter(item=>{
    const key=identity(item);
    if (!eligible(item) || saved.has(key)) return false;
    saved.add(key);
    return true;
  });
  if (!fresh.length) return [];
  const rows=describe([...library.filter(eligible),...fresh],nodes);
  return rankPicks(rows.slice(0,-fresh.length),rows.slice(-fresh.length)).map(p=>({...p,item:p.item.raw}));
}

function remaining(e:LibraryEntry) {
  const progress=Math.max(0,Number(e.watchedEpisodes)||0);
  if (e.mediaType==='anime') {
    const details=e.node ? {[mediaKey(e)]:e.node} : {};
    const current=timeFor(e,false,details);
    if (!current.fullMinutes || (e.nextAiringEpisode && current.status!=='FINISHED') || ['RELEASING','NOT_YET_RELEASED','current','upcoming'].includes(current.status)) return null;
    const minutes=timeFor({...e,status:'completed'},false,details).minutes-current.minutes;
    return minutes>0 ? minutes : null;
  }
  if (e.mediaType==='vn') {
    const length=Number(e.node?.estimatedLengthMinutes || e.estimatedLengthMinutes || e.attributes?.estimatedLengthMinutes);
    if (Number.isFinite(length) && length>0 && progress<100) return Math.ceil(length*(100-progress)/100);
  }
  return null;
}

export function backlog(library:LibraryEntry[], catalogue=cachedCatalogue()) {
  const rows=describe(library.filter(eligible),lookup(catalogue));
  const targets=rows.filter(e=>['planned','paused','watching'].includes(e.status));
  const history=rows.filter(e=>!['planned','paused','watching'].includes(e.status));
  return rankPicks(history,targets,true).map(({item:e,reason,weight})=>{
    const minutes=remaining(e);
    const progress=profileProgress(e);
    const label=e.status==='planned' ? 'Planned' : e.status==='paused' ? 'Paused' : 'In progress';
    const detail=minutes ? '~'+exactTime(minutes)+' left' : 'Length unknown';
    return {item:e.raw,imageUrl:e.imageUrl,id:e.kitsuId,medium:e.mediaType,status:e.status,minutes,weight,
      title:e.title,updated:timeOf(e),label,detail,progress,reason:reason || ''};
  });
}

export function shortlist(rows:ReturnType<typeof backlog>, medium:string, status:string, order:string, budget:number, skipped:string[]) {
  const hidden=new Set(skipped);
  const matches=rows.filter(row=>(!medium || row.medium===medium) && (!status || row.status===status) &&
    (!budget || (row.minutes!==null && row.minutes<=budget)) && !hidden.has(row.id));
  if (order==='short') matches.sort((a,b)=>(a.minutes ?? Infinity)-(b.minutes ?? Infinity));
  if (order==='old') matches.sort((a,b)=>(a.updated || Infinity)-(b.updated || Infinity));
  if (order==='recent') matches.sort((a,b)=>b.updated-a.updated);
  return matches;
}
