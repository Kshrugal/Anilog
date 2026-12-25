import { analyticsMedia, entryId, statusOf, validCompletionDate, timeFor, type LibraryEntry, type analyze } from './analytics';
import { catalogueAliases, mediaKey, relationKind, type Catalogue } from './franchises';
import { readVnJournal } from './vn-journal';
import type { SteamObservation } from './steam-history';

export type StatsData = ReturnType<typeof analyze>;
export const mediumName = { anime: 'Anime', manga: 'Manga', game: 'Game', vn: 'Visual novel' };
export const rating = (e: LibraryEntry) => Number(e.score) > 0 && Number(e.score) <= 10 ? Number(e.score) : 0;
export function mean(entries: LibraryEntry[]) {
  const scores = entries.map(rating).filter(Boolean);
  return scores.length ? scores.reduce((a,b)=>a+b,0)/scores.length : 0;
}
type Moment = { day: string; kind: 'Started'|'Finished'|'Session'|'Steam'; item: LibraryEntry; minutes?: number; milestone?: number };
export function timeline(entries: LibraryEntry[], owner: boolean, observations: SteamObservation[] = []) {
  const events: Moment[] = [];
  const undated: LibraryEntry[] = [];
  const visible = new Map<string, LibraryEntry>();
  for (const item of entries) {
    if (item.hiddenFromStats) continue;
    visible.set(entryId(item),item);
    const done = statusOf(item)==='completed';
    const finish = done && validCompletionDate(item.completedAt);
    const start = validCompletionDate(item.startedAt) && (!finish || item.startedAt <= item.completedAt);
    if (start) events.push({day:item.startedAt,kind:'Started',item});
    if (finish) events.push({day:item.completedAt,kind:'Finished',item});
    if ((done && !finish) || (!done && !start && statusOf(item)!=='planned')) undated.push(item);
    if (owner && item.vnJournal && analyticsMedia(item)==='vn') {
      for (const run of readVnJournal(item).runs) for (const session of run.sessions) {
        if (validCompletionDate(session.date)) events.push({day:session.date,kind:'Session',item,minutes:session.minutes});
      }
    }
  }
  if (owner) for (const row of observations) {
    const item = visible.get(row.id);
    if (item && validCompletionDate(row.day)) events.push({day:row.day,kind:'Steam',item,minutes:row.minutes});
  }
  events.sort((a,b)=>a.day.localeCompare(b.day));
  let total = 0;
  const months = new Map<string,Moment[]>();
  const days = new Map<string,number>();
  for (const event of events) {
    if (event.kind==='Finished') {
      total++;
      if ([1,10,25,50,75].includes(total) || total%100===0) event.milestone=total;
    }
    const key = event.day.slice(0,7);
    if (!months.has(key)) months.set(key,[]);
    months.get(key).push(event);
    days.set(event.day,(days.get(event.day)||0)+1);
  }
  return {months:[...months].reverse(),days,undated,total};
}

export function patterns(entries: LibraryEntry[], stats: StatsData, catalogue: Catalogue) {
  const aliases = catalogueAliases(catalogue);
  const nodes = new Map(Object.values(catalogue).map(node => [node.key, node]));
  for (const [key,target] of aliases) nodes.set(key,nodes.get(target));
  const eras = new Map<number,LibraryEntry[]>();
  const media = new Map<string,LibraryEntry[]>();
  const pairs = new Map<string,[LibraryEntry,LibraryEntry]>();
  const publicScores: {item:LibraryEntry; gap:number; score:number; popularity:number}[] = [];
  const visible = entries.filter(e=>!e.hiddenFromStats);
  const saved = new Map(visible.map(e=>[nodes.get(mediaKey(e))?.key || mediaKey(e),e]));
  const minutes = (e: LibraryEntry)=>stats.times[entryId(e)].minutes;
  let backlog = 0, estimated = 0, plans = 0;
  for (const item of visible) {
    const medium = analyticsMedia(item);
    const node = nodes.get(mediaKey(item));
    const year = Number(String(node?.year || item.releaseYear || item.year || item.startDate || item.attributes?.startDate || item.releaseDate).match(/^[12]\d{3}\b/)?.[0]);
    if (year) {
      const era = Math.floor(year/10)*10;
      if (!eras.has(era)) eras.set(era,[]);
      eras.get(era).push(item);
    }
    if (!media.has(medium)) media.set(medium,[]);
    media.get(medium).push(item);
    if (statusOf(item)==='planned') {
      plans++;
      const runtime = stats.times[entryId(item)];
      if (medium==='anime' && runtime.fullMinutes && !['RELEASING','NOT_YET_RELEASED','current','upcoming'].includes(runtime.status)) {
        const full = timeFor({...item,status:'completed'},false,catalogue,aliases).minutes;
        backlog+=Math.max(0,full-minutes(item));
        estimated++;
      }
    }
    if (!rating(item) || !node) continue;
    if (node.averageScore>0 && node.averageScore<=100 && node.key.startsWith('anilist:')) {
      publicScores.push({item,score:node.averageScore/10,gap:rating(item)-node.averageScore/10,popularity:node.popularity});
    }
    for (const edge of node.relations || []) {
      const other = saved.get(nodes.get(edge.key)?.key || edge.key);
      const kind = relationKind(edge);
      if (!other || !rating(other) || edge.official===false || analyticsMedia(other)===medium || !['SOURCE','ADAPTATION'].includes(kind)) continue;
      const pair: [LibraryEntry,LibraryEntry] = kind==='SOURCE' ? [other,item] : [item,other];
      pairs.set(JSON.stringify(pair.map(entryId)),pair);
    }
  }
  const timed = visible.filter(e=>minutes(e)>0).sort((a,b)=>minutes(b)-minutes(a));
  const spans = visible.filter(e=>validCompletionDate(e.startedAt) && statusOf(e)==='completed' && validCompletionDate(e.completedAt) && e.startedAt<=e.completedAt)
    .map(item=>({item,days:1+(Date.parse(item.completedAt)-Date.parse(item.startedAt))/86400000})).sort((a,b)=>a.days-b.days);
  const ongoing = visible.filter(e=>statusOf(e)==='watching' && validCompletionDate(e.startedAt)).sort((a,b)=>a.startedAt.localeCompare(b.startedAt));
  const gems = publicScores.filter(r=>r.popularity>0 && r.popularity<10000 && rating(r.item)>=8).sort((a,b)=>a.popularity-b.popularity);
  return {media:[...media],eras:[...eras].sort(([a],[b])=>b-a),pairs:[...pairs.values()],backlog,estimated,plans,timed,spans,ongoing,gems,
    publicScores:publicScores.sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap))};
}
