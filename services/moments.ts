import { isGameId, profileMediaId, profileMediaType } from './profile';

export const kinds = ['Moment','Quote','Note','Review draft'] as const;
export type Moment = { id:string; kind:typeof kinds[number]; location:string; text:string; spoiler:boolean; favorite:boolean };
export const maxMoments = 60;
export function readMoments(value:unknown):Moment[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap(m=>{
    if (!m || typeof m.id!=='string' || seen.has(m.id) || !kinds.includes(m.kind) || typeof m.text!=='string') return [];
    seen.add(m.id);
    return [{id:m.id,kind:m.kind,text:m.text.slice(0,1000),location:typeof m.location==='string'?m.location.slice(0,80):'',
      spoiler:m.spoiler===true,favorite:m.favorite===true}];
  }).slice(0,maxMoments);
}
export function reviewTarget(item:any) {
  const id = profileMediaId(item);
  if (item.hiddenFromStats || !item.title || id.startsWith('game:custom:')) return null;
  if (!isGameId(id) && !/^(anilist:|manga:|v)?[1-9]\d*$/.test(id)) return null;
  // Explicit projection. Never publish a private note, draft, locator or Steam identity.
  return {animeKitsuId:id,animeTitle:String(item.title),animeImageUrl:item.imageUrl || '',mediaType:profileMediaType(item)};
}
export function reviewFields(item:any,text:string,score:number,spoiler:boolean) {
  const target = reviewTarget(item);
  if (!target || !text.trim() || text.length>1000 || !Number.isInteger(score*2) || score<0 || score>10) return null;
  return {...target, type:'micro_review',noteContent:text.trim(),spoiler,context:score?'reviewed '+score+'/10':'reviewed',
    ...(score?{reviewScore:score}:{})};
}
