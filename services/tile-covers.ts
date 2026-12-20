import { mappedAnimePoster } from './anilist';
import { createMediaCache } from './media-cache';
import { vnCover } from './vndb';
import { safeArtwork } from './profile-identity';

export type CoverTitle={media:'anime'|'manga'|'vn';sourceId:string;kitsu:boolean;malId?:number};
const cache=createMediaCache<string[]>({ttlMs:30*60_000,maxEntries:80});
export const coverKey=(url:string)=>url.replace(/\/cover\/(medium|large|small)\/[bmx]+(\d+)/,'/cover/$2')
  .replace(/https:\/\/[st]\.vndb\.org\/cv(\.t)?\//, '/cv/')
  .replace(/\/poster_image\/(?:tiny|small|medium|large|original)[.-].*$/,'/poster_image');

export function isPoster(url:string) {
  return safeArtwork(url) && /^https:\/\/(?:s[45]\.anilist\.co\/file\/anilistcdn\/media\/(?:anime|manga)\/cover\/|[st]\.vndb\.org\/cv(?:\.t)?\/|media\.kitsu\.(?:app|io)\/(?:anime|manga)\/\d+\/poster_image\/)/.test(url);
}
async function catalogue(url:string,body?:object) {
  const res=await fetch(url,{signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer',
    ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})});
  if (!res.ok) throw new Error('Cover catalogue unavailable');
  return res.json();
}

async function lookup({media,sourceId,kitsu,malId}:CoverTitle):Promise<string[]> {
  if (media==='vn') {
    const id=sourceId.replace(/^(?:vndb:)?v?/,'v');
    if (!/^v[1-9]\d*$/.test(id)) return [];
    const data=await catalogue('https://api.vndb.org/kana/release',{
      filters:['and',['vn','=', ['id','=',id]],['official','=',1]],
      fields:'id,images.url,images.type,images.dims,images.sexual,images.violence,images.votecount',results:30,
    });
    return data.results.flatMap(release=>release.images || []).filter(img=>img.type==='pkgfront' &&
      img.dims?.[0]>0 && img.dims[0]<img.dims[1] && img.sexual===0 && img.violence===0).map(img=>vnCover(img));
  }
  if (kitsu && /^\d+$/.test(sourceId)) {
    const {data}=await catalogue('https://kitsu.io/api/edge/anime/'+sourceId+'/mappings');
    const mapping=data.find(m=>m.attributes.externalSite==='anilist/anime') ||
      data.find(m=>m.attributes.externalSite==='myanimelist/anime');
    const id=Number(mapping?.attributes.externalId);
    return Number.isSafeInteger(id) && id>0 ? [await mappedAnimePoster(id,mapping.attributes.externalSite==='myanimelist/anime')] : [];
  }
  if (!Number.isSafeInteger(malId) || !malId) return [];
  const site='myanimelist/'+media;
  const query=new URLSearchParams({'filter[externalSite]':site,'filter[externalId]':String(malId),include:'item'});
  const {data,included}=await catalogue('https://kitsu.io/api/edge/mappings?'+query);
  const item=data.find(m=>m.attributes.externalSite===site && Number(m.attributes.externalId)===malId)?.relationships?.item?.data;
  const attrs=included?.find(row=>row.type===media && row.id===item?.id)?.attributes;
  return attrs && !attrs.nsfw ? [attrs.posterImage?.large || attrs.posterImage?.original] : [];
}
export function otherCovers(title:CoverTitle) {
  return cache.get([title.media,title.sourceId,title.kitsu,title.malId].join('/'),async()=>
    [...new Set((await lookup(title)).filter(isPoster))].slice(0,12));
}
