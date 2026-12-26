import { type analyze, validCompletionDate, analyticsMedia, finite, statusOf, type LibraryEntry } from './analytics';

export const insightMedia = (entry: LibraryEntry) => ({ anime: 'Anime', manga: 'Manga', vn: 'Visual novels', game: 'Games' })[analyticsMedia(entry)];
export const insightScore = (entry: LibraryEntry) => {
  const value = finite(entry.score);
  return value <= 10 ? value : 0;
};

export function ratingBreakdown(entries: LibraryEntry[]) {
  const groups = new Map<string, { scores: number[]; completed: number; unratedCompleted: number }>();
  for (const entry of entries) {
    const media = insightMedia(entry);
    const group = groups.get(media) || { scores: [], completed: 0, unratedCompleted: 0 };
    const score = insightScore(entry);
    if (score) group.scores.push(score);
    if (statusOf(entry) === 'completed') {
      group.completed++;
      if (!score) group.unratedCompleted++;
    }
    groups.set(media, group);
  }
  return [...groups].map(([media, group]) => ({
    media, rated: group.scores.length, completed: group.completed, unratedCompleted: group.unratedCompleted,
    mean: group.scores.length ? group.scores.reduce((sum, score) => sum + score, 0) / group.scores.length : null,
  }));
}

export function scorePatterns(entries:LibraryEntry[]) {
  const scores=new Map<number,LibraryEntry[]>();
  const years=new Map<string,number[]>();
  let sum=0, count=0;
  for(const entry of entries) {
    const score=insightScore(entry);
    if(!score) continue;
    sum+=score;
    count++;
    if(!scores.has(score)) scores.set(score,[]);
    scores.get(score).push(entry);
    if(statusOf(entry)!=='completed' || !validCompletionDate(entry.completedAt)) continue;
    const year=entry.completedAt.slice(0,4);
    if(!years.has(year)) years.set(year,[]);
    years.get(year).push(score);
  }
  const bins=[...scores].sort(([a],[b])=>a-b);
  const peak=Math.max(0,...bins.map(([,items])=>items.length));
  const modes=peak>1 ? bins.filter(([,items])=>items.length===peak).map(([score])=>score) : [];
  const trend=[...years].sort(([a],[b])=>b.localeCompare(a)).map(([year,values])=>({
    year, count:values.length, mean:values.reduce((sum,n)=>sum+n,0)/values.length
  }));
  return {bins,modes,peak,trend,mean:count?sum/count:0,count};
}

export function consistentGroups(groups:ReturnType<typeof analyze>['groups']) {
  return groups.filter(group=>group.scores.length>=3 && group.scores.every(n=>n>=8))
    .map(group=>({group,mean:group.scores.reduce((a,b)=>a+b,0)/group.scores.length}))
    .sort((a,b)=>b.mean-a.mean || b.group.scores.length-a.group.scores.length);
}
