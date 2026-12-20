type Entry = Record<string, any>;
export const sectionLabels = {
  resume: 'Continue', activity: 'Recent activity', next: 'Up next', stats: 'Quick stats',
  recent: 'Recently updated', picks: 'From your backlog',
};
export type Section = keyof typeof sectionLabels;
const sections = Object.keys(sectionLabels) as Section[];
export function homePreferences(raw?: any) {
  const valid = (value: unknown): Section[] => Array.isArray(value)
    ? [...new Set(value.filter(id => sections.includes(id)))] : [];
  return {
    order: [...new Set([...valid(raw?.order), ...sections])],
    hidden: Array.isArray(raw?.hidden) ? valid(raw.hidden) : sections.slice(2),
    carousel: raw?.carousel === true, following: raw?.following === true,
  };
}
export const timeOf = (entry: Entry) => Number(entry.updatedAt?.toMillis?.() ?? entry.updatedAt ?? 0) || 0;
export function signalGenres(library: Entry[]) {
  const weights = new Map<string, number>();
  for (const item of library) {
    if (item.hiddenFromStats || item.linkedVnId || item.status === 'planned') continue;
    const weight = item.status === 'dropped' ? -3 : (item.favorite ? 4 : 0) + (item.score ? Number(item.score) - 6 : 0);
    for (const genre of Array.isArray(item.genres) ? item.genres : []) if (typeof genre === 'string') weights.set(genre, (weights.get(genre) || 0) + weight);
  }
  return [...weights].filter(([, score]) => score > 0).sort((a,b) => b[1] - a[1]).map(([name]) => name);
}
// Index once per library. Only structured catalogue fields and explicit tags are signals.
function signals(item: Entry) {
  const data = { ...item.attributes, ...item };
  const features = new Map<string, {label:string; strength:number}>();
  function add(kind:string, value:unknown, strength:number) {
    if (typeof value !== 'string' || !value.trim()) return;
    const name = value.trim();
    features.set(kind + ':' + name.normalize('NFKC').toLowerCase(), {label:name, strength});
  }
  add('series', data.franchiseName || data.franchise, 6);
  for (const [key, strength] of [['genres',1],['personalTags',2],['studios',2],['developers',4],['authors',4]] as const) {
    if (Array.isArray(data[key])) for (const v of data[key]) add(key, v?.name || v, strength);
  }
  return features;
}

export function rankPicks(library: Entry[], candidates: Entry[], includeUnmatched = false) {
  const ratings = library.filter(e=>!e.hiddenFromStats && !e.linkedVnId && e.status!=='planned' && e.status!=='dropped' && e.score>0 && e.score<=10);
  const baseline = ratings.length >= 4 ? ratings.reduce((n,e)=>n+Number(e.score),0)/ratings.length : 7;
  const index = new Map<string,{total:number; best:number; source?:Entry}>();
  const seen = new Set<string>();
  const id = (e:Entry)=>String(e.kitsuId || e.id || '');
  for (const entry of library) {
    if (entry.status!=='planned' || entry.hiddenFromStats || entry.linkedVnId) seen.add(id(entry));
    if (entry.hiddenFromStats || entry.linkedVnId || entry.status==='planned') continue;
    const score = Number(entry.score);
    const weight = entry.status==='dropped' ? -3 : entry.favorite ? 5 :
      score>0 && score<=5 ? Math.max(-4,score-6) :
      score>5 && score<=10 ? Math.max(-4,Math.min(4,score-baseline+(score>=8 ? 1 : 0))) : 0;
    if (!weight) continue;
    for (const key of signals(entry).keys()) {
      const signal = index.get(key) || {total:0, best:0};
      signal.total += weight;
      if (weight>signal.best) { signal.best=weight; signal.source=entry; }
      index.set(key,signal);
    }
  }
  return candidates.flatMap(item=>{
    if (!id(item) || seen.has(id(item)) || item.hiddenFromStats || item.linkedVnId) return [];
    seen.add(id(item));
    let weight = item.priority==='high' ? 5 : item.priority==='low' ? -2 : 0;
    const evidence:{label:string; source:Entry; points:number}[]=[];
    for (const [key,feature] of signals(item)) {
      const signal=index.get(key);
      if (!signal) continue;
      const points=Math.sign(signal.total)*Math.log2(1+Math.abs(signal.total))*feature.strength;
      weight+=points;
      if (points>0 && signal.source) evidence.push({label:feature.label,source:signal.source,points});
    }
    evidence.sort((a,b)=>b.points-a.points);
    const source=evidence[0]?.source;
    const title=source?.title || source?.canonicalTitle;
    const labels=[...new Set(evidence.filter(e=>e.source===source).map(e=>e.label))].slice(0,2);
    const why = title ? labels.join(' & ')+' · Like '+title+(source.favorite?' (favorite)':' ('+Number(source.score)+'/10)') :
      labels.length ? labels.join(' & ')+' · Based on your ratings' : '';
    const reason = [item.priority==='high'?'High on your list':'',why].filter(Boolean).join(' · ');
    if (!includeUnmatched && (!reason || (weight<=0 && item.priority!=='high'))) return [];
    return [{item,weight,reason}];
  }).sort((a,b)=>b.weight-a.weight);
}
export const emptyFilters = { hideCompleted: false, year: '', status: '', duration: '', sort: '' };
export function filterResults<T extends Entry>(items: T[], filters: typeof emptyFilters, saved: Map<string, any>) {
  const visible = items.filter(item => {
    const data = item.attributes || item;
    if (filters.hideCompleted && saved.get(item.id)?.status === 'completed') return false;
    if (filters.year && String(data.seasonYear || item.released?.slice(0,4) || '') !== filters.year) return false;
    if (filters.status && data.status !== filters.status) return false;
    const minutes = Number(data.episodeLength || item.minutes || data.estimatedLengthMinutes);
    if (filters.duration && (!(minutes > 0) || minutes > Number(filters.duration))) return false;
    return true;
  });
  if (filters.sort) visible.sort((a,b) => {
    const value = (item: Entry) => Number((item.attributes || item)[filters.sort] ||
      (filters.sort === 'seasonYear' ? item.released?.slice(0,4) : 0) || 0);
    return value(b) - value(a);
  });
  return visible;
}
