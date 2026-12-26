import { progressLimit } from './tracking';
import { validCompletionDate } from './analytics';
import { profileMediaType, isGameId } from './profile';
import { parseFillerEpisodes } from './anime-filler';

type Entry=Record<string,any>;
const idOf=(row:Entry)=>String(row.id || row.kitsuId || '');
const name=(row:Entry)=>typeof row.title==='string'?row.title.trim():'';
const identity=(row:Entry)=>{
  const id=idOf(row);
  const media=profileMediaType(row);
  if(media==='anime' && /^[1-9]\d*$/.test(String(row.anilistId))) return 'anilist:'+row.anilistId;
  return id.replace(/^kitsu:(?=\d+$)|^vndb:(?=v\d+$)/,'');
};
const titleKey=(row:Entry)=>profileMediaType(row)+':'+name(row).normalize('NFKC').toLowerCase();

export function libraryIssues(entries:Entry[], linked?:any) {
  const ids=new Set<string>(),titles=new Map<string,string>();
  const issues:{entry:Entry; reasons:string[]}[]=[];
  for(const entry of entries) {
    if(entry.linkedVnId) continue;
    const reasons:string[]=[];
    const kind=profileMediaType(entry), id=identity(entry);
    if(!name(entry) || name(entry)==='Unknown') reasons.push('Missing title');
    if(kind!=='game' && !entry.imageUrl && !entry.attributes?.posterImage?.original) reasons.push('Missing cover');
    if(ids.has(id)) reasons.push('Duplicate provider ID');
    else if(name(entry) && titles.has(titleKey(entry)) && titles.get(titleKey(entry))!==id)
      reasons.push('Same title · check edition');
    ids.add(id);
    titles.set(titleKey(entry),id);
    const limit=progressLimit(entry);
    const progress=Number(entry.watchedEpisodes ?? 0);
    if(kind!=='game' && (!Number.isSafeInteger(progress) || progress<0 || (limit && progress>limit) ||
      (limit && entry.status==='completed' && progress!==limit) ||
      (limit && entry.status==='watching' && progress===limit))) reasons.push('Check progress');
    if((entry.startedAt && !validCompletionDate(entry.startedAt)) || (entry.completedAt && !validCompletionDate(entry.completedAt)) ||
      (entry.startedAt && entry.completedAt && entry.startedAt>entry.completedAt)) reasons.push('Check dates');
    const score=Number(entry.score ?? 0);
    if(!Number.isFinite(score) || score<0 || score>10) reasons.push('Check score');
    const steam=entry.vnJournal?.steamPlaytime;
    if(linked && steam && (steam.steamId!==linked.steamId || linked.novelLinks?.[steam.appId]!==id)) reasons.push('Check Steam link');
    if(reasons.length) issues.push({entry,reasons});
  }
  return issues;
}

const integer=(v:unknown,max=1000000)=>Number.isSafeInteger(v) && Number(v)>=0 && Number(v)<=max;
const text=(v:unknown,max:number)=>typeof v==='string' && v.length<=max?v:'';
const strings=(v:unknown)=>Array.isArray(v)?v.filter(x=>typeof x==='string' && x.length<=80).slice(0,50):[];
const idPattern=/^(?:(?:anilist:|manga:|kitsu:|mal:)?[1-9]\d{0,11}|(?:vndb:)?v[1-9]\d{0,11})$/;

// Backup files are untrusted. Rebuild a small set of supported fields, never
// pass through sharing flags, account links, sync settings, or arbitrary keys.
function supported(row:Entry,game:boolean,poster:(url:string)=>boolean):Entry|null {
  const id=idOf(row);
  if(!name(row) || name(row).length>(game?160:500) || row.linkedVnId ||
    (game?!isGameId(id):!idPattern.test(id)) || (row.kitsuId && String(row.kitsuId)!==id)) return null;
  const score=row.score ?? 0;
  if(!Number.isFinite(score) || score<0 || score>10) return null;
  const mediaType=game?'game':/^manga:/.test(id)?'manga':/^(vndb:)?v/.test(id)?'vn':'anime';
  if(row.mediaType && row.mediaType!==mediaType) return null;
  const status=row.status || 'planned';
  if(!['completed','planned','paused','dropped',...(game?['playing','replaying']:['watching'])].includes(status)) return null;
  if([row.startedAt,row.completedAt].some(d=>d && !validCompletionDate(d)) ||
    (row.startedAt && row.completedAt && row.startedAt>row.completedAt)) return null;
  const record:Entry={title:name(row),mediaType,status,score,hiddenFromStats:true,notes:text(row.notes,game?2000:20000)};
  if(row.completedAt) record.completedAt=row.completedAt;
  if(text(row.franchiseName,120)) record.franchiseName=row.franchiseName;
  if(game) {
    if(!integer(row.playtimeMinutes,6000000) || !Number.isInteger(score*2)) return null;
    return {...record,playtimeMinutes:row.playtimeMinutes,platform:text(row.platform,60),shareOnProfile:false,profileShareSource:'manual'};
  }
  const watchedEpisodes=row.watchedEpisodes ?? 0,totalEpisodes=row.totalEpisodes ?? 0;
  if(!integer(watchedEpisodes) || !integer(totalEpisodes) ||
    (mediaType==='vn'?watchedEpisodes>100:totalEpisodes>0 && watchedEpisodes>totalEpisodes)) return null;
  const image=text(row.imageUrl,2048);
  Object.assign(record,{kitsuId:id,watchedEpisodes,totalEpisodes,imageUrl:image && poster(image)?image:'',
    provider:mediaType==='vn'?'vndb':/^(anilist|manga):/.test(id)?'anilist':'kitsu',
    showType:mediaType==='vn'?'Visual Novel':text(row.showType,40),favorite:row.favorite===true,
    shareNoteActivity:false,genres:strings(row.genres),personalTags:strings(row.personalTags)});
  if(row.startedAt) record.startedAt=row.startedAt;
  if(integer(row.anilistId) && row.anilistId>0) record.anilistId=row.anilistId;
  if(integer(row.repeatCount,10000)) record.repeatCount=row.repeatCount;
  if(integer(row.durationMinutes,10000)) record.durationMinutes=row.durationMinutes;
  if(['high','normal','low'].includes(row.priority)) record.priority=row.priority;
  const hours=mediaType==='vn'?'vnPlaytimeHours':mediaType==='manga'?'readingTimeHours':'';
  if(hours && Number.isFinite(row[hours]) && row[hours]>=0 && row[hours]<=100000) record[hours]=row[hours];
  if(mediaType==='anime' && text(row.skippedAnimeFiller,4000) && parseFillerEpisodes(row.skippedAnimeFiller,totalEpisodes)) {
    record.skippedAnimeFiller=row.skippedAnimeFiller;
    record.skipFillerOnRewatches=row.skipFillerOnRewatches===true;
  }
  return record;
}

export function restorePlan(file:any,existing:Entry[],poster:(url:string)=>boolean) {
  if(!Array.isArray(file?.animeList) || typeof file.username!=='string' || typeof file.exportedAt!=='string' ||
    !Number.isFinite(Date.parse(file.exportedAt)) || !Array.isArray(file.games ?? []) ||
    file.animeList.length+(file.games?.length || 0)>20000) throw new Error('Choose an AniLog JSON backup.');
  const ids=new Set(existing.flatMap(row=>[idOf(row),identity(row)]));
  const linkedApps=new Set(existing.map(row=>row.vnJournal?.steamPlaytime?.appId).filter(Boolean).map(id=>'game:steam:'+id));
  const entries:{id:string;game:boolean;data:Entry}[]=[];
  let unsupported=0,duplicates=0;
  for(const game of [false,true]) for(const row of (game?file.games||[]:file.animeList)) {
    if(!row || typeof row!=='object' || Array.isArray(row)) {unsupported++;continue;}
    const data=supported(row,game,poster);
    if(!data) {unsupported++;continue;}
    const id=idOf(row), key=identity({...data,id});
    if(ids.has(id) || ids.has(key) || linkedApps.has(id)) {duplicates++;continue;}
    ids.add(id);ids.add(key);
    if(!game && integer(row.vnJournal?.steamPlaytime?.appId,4294967295)) linkedApps.add('game:steam:'+row.vnJournal.steamPlaytime.appId);
    entries.push({id,game,data});
  }
  return {entries,duplicates,unsupported,username:text(file.username,100),date:file.exportedAt.slice(0,10)};
}
