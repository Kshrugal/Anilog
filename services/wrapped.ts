import { analyticsMedia, entryId, statusOf, validCompletionDate, type LibraryEntry } from './analytics';
import { mean, rating, timeline, type StatsData } from './stats-history';
import type { SteamObservation } from './steam-history';

export const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const pad = (n:number)=>String(n).padStart(2,'0');
export function localDay(date:Date) {
  return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-');
}
export function periodName(key:string) {
  return key.length===4 ? key : months[Number(key.slice(5,7))-1]+' '+key.slice(0,4);
}
export function priorPeriod(key:string) {
  const year=Number(key.slice(0,4)), month=Number(key.slice(5));
  return month ? (month===1 ? year-1+'-12' : year+'-'+pad(month-1)) : String(year-1);
}
// Compare a partial month/year only with the same elapsed calendar span.
export function cutoff(key:string,today:string) {
  const prior=priorPeriod(key);
  if (!today.startsWith(key)) return prior+'-99';
  const end=prior+today.slice(key.length);
  const lastDay=new Date(Date.UTC(Number(end.slice(0,4)),Number(end.slice(5,7)),0)).getUTCDate();
  return end.slice(0,-2)+pad(Math.min(Number(end.slice(-2)),lastDay));
}

export function datedLibrary(entries:LibraryEntry[], history:SteamObservation[], today:string) {
  const visible=entries.filter(e=>!e.hiddenFromStats && !e.linkedVnId);
  const data=timeline(visible,true,history.filter(r=>validCompletionDate(r.day) && r.minutes>0));
  const events=data.months.flatMap(([,rows])=>rows).filter(e=>e.day<=today && validCompletionDate(e.day))
    .sort((a,b)=>a.day.localeCompare(b.day));
  const years=[...new Set(events.map(e=>e.day.slice(0,4)))].reverse();
  const missing=visible.filter(e=>statusOf(e)==='completed' && !validCompletionDate(e.completedAt)).length;
  return {events,years,missing};
}
type Events=ReturnType<typeof datedLibrary>['events'];
function summarize(events:Events) {
  const finished=events.filter(e=>e.kind==='Finished');
  const scores=finished.map(e=>e.item).filter(e=>rating(e)>0);
  const days=new Map<string,number>();
  const buckets=new Map<string,LibraryEntry[]>();
  const mix={anime:0,manga:0,vn:0,game:0};
  let sessionMinutes=0,steamMinutes=0,starts=0;
  for (const event of events) {
    if (event.kind==='Steam') { steamMinutes+=event.minutes; continue; }
    days.set(event.day,(days.get(event.day)||0)+1);
    if (event.kind==='Started') starts++;
    if (event.kind==='Session') sessionMinutes+=event.minutes || 0;
    if (event.kind!=='Finished') continue;
    mix[analyticsMedia(event.item)]++;
    const month=event.day.slice(0,7);
    if (!buckets.has(month)) buckets.set(month,[]);
    buckets.get(month).push(event.item);
  }
  let streak=0,run=0,previous=0;
  for (const day of days.keys()) {
    const time=Date.parse(day);
    run=time-previous===86400000 ? run+1 : 1;
    streak=Math.max(streak,run);
    previous=time;
  }
  const peak=[...days].sort((a,b)=>b[1]-a[1])[0];
  const best=[...buckets].map(([month,items])=>({month,score:mean(items),count:items.filter(e=>rating(e)>0).length}))
    .filter(m=>m.count).sort((a,b)=>b.score-a.score || b.count-a.count)[0];
  return {finished,starts,days:days.size,peak,best,streak,mix,buckets,sessionMinutes,steamMinutes,
    average:mean(scores),rated:scores.length,activity:events.length};
}

export function recap(events:Events,key:string,today:string,stats:StatsData) {
  const prior=priorPeriod(key), end=cutoff(key,today);
  const current=events.filter(e=>e.day.startsWith(key));
  const now=summarize(current);
  const before=summarize(events.filter(e=>e.day.startsWith(prior) && e.day<=end));
  const minutes=(e:LibraryEntry)=>stats.times[entryId(e)]?.minutes || 0;
  const ids=new Set(now.finished.map(e=>entryId(e.item)));
  const groups=stats.groups.map(group=>{
    const titles=group.entries.filter(e=>ids.has(entryId(e)));
    return {group,count:titles.length,time:titles.reduce((n,e)=>n+minutes(e),0)};
  }).filter(x=>x.count).sort((a,b)=>b.time-a.time || b.count-a.count);
  const biggest=now.finished.map(e=>e.item).filter(e=>minutes(e)>0).sort((a,b)=>minutes(b)-minutes(a))[0];
  const discovery=current.filter(e=>e.kind==='Started' && (e.item.favorite || rating(e.item)>0))
    .sort((a,b)=>Number(!!b.item.favorite)-Number(!!a.item.favorite) || rating(b.item)-rating(a.item))[0]?.item;
  const favorites=now.finished.map(e=>e.item).sort((a,b)=>rating(b)-rating(a) || Number(!!b.favorite)-Number(!!a.favorite));
  const milestones=now.finished.filter(e=>e.milestone);
  const total=events.filter(e=>e.kind==='Finished' && e.day.slice(0,key.length)<=key).length;
  const next=[1,10,25,50,75].find(n=>n>total) || (Math.floor(total/100)+1)*100;
  return {now,before,prior,end,discovery,biggest,groups,favorites,milestones,total,next};
}
export type Recap=ReturnType<typeof recap>;
