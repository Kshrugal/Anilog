import { exactTime, remainingMinutes, analyticsMedia, entryId, statusOf, validCompletionDate, type analyze, type LibraryEntry } from './analytics';
import { catalogueAliases, mediaKey, relationKind, sourceUrl, type Catalogue } from './franchises';

export type Stats = ReturnType<typeof analyze>;
export type Group = Stats['groups'][number];
export type Medium = ReturnType<typeof analyticsMedia>;
export const poster = (e: LibraryEntry): string => e.imageUrl || e.attributes?.posterImage?.small || e.bannerUrl || '';
export const meanScore = (scores: number[]) => scores.length ? scores.reduce((sum, x) => sum + x, 0) / scores.length : 0;
export const finishYear = (entry: LibraryEntry) => statusOf(entry) === 'completed' && validCompletionDate(entry.completedAt) ? entry.completedAt.slice(0, 4) : '';
export const scoreOf = (e: LibraryEntry) => Number(e.score) > 0 && Number(e.score) <= 10 ? Number(e.score) : 0;

export function mapGroups(groups: Group[], times: Stats['times'], year: string, metric: string) {
  return groups.map(group => {
    const entries = year ? group.entries.filter(e => finishYear(e) === year) : group.entries;
    const value = metric === 'rating' ? meanScore(entries.map(scoreOf).filter(Boolean))
      : metric === 'completed' ? entries.filter(e => statusOf(e) === 'completed').length
      : entries.reduce((sum, e) => sum + times[entryId(e)].minutes, 0);
    return { group, entries, value };
  }).filter(row => row.value > 0).sort((a,b) => b.value - a.value || a.group.name.localeCompare(b.group.name));
}

const links: Record<string, [string, string]> = {
  PREQUEL: ['Prequel','Sequel'], SEQUEL: ['Sequel','Prequel'], SIDE_STORY: ['Side story','Parent story'],
  PARENT: ['Parent story','Side story'], SOURCE: ['Source','Adaptation'], ADAPTATION: ['Adaptation','Source'],
  SPIN_OFF: ['Spin-off','Parent story'], SUMMARY: ['Summary','Original'], COMPILATION: ['Compilation','Original'],
  ALTERNATIVE: ['Alternative','Alternative'], SAME_UNIVERSE: ['Same universe','Same universe'],
};
type Branch = { key: string; title: string; label: string; entry?: LibraryEntry; url: string };

export function exploreGroup(group: Group, catalogue: Catalogue, library: LibraryEntry[]) {
  const aliases = catalogueAliases(catalogue);
  const nodes = new Map(Object.values(catalogue).map(node => [node.key, node]));
  for (const [key,target] of aliases) nodes.set(key,nodes.get(target));
  const identity = (e: LibraryEntry) => nodes.get(mediaKey(e))?.key || mediaKey(e);
  const known = new Set(library.map(identity));
  const members = new Map(group.entries.map(e => [identity(e), e]));
  const graph = new Map<string, Map<string, Branch>>();
  function add(from: string, to: string, label: string) {
    const entry = members.get(to);
    const node = nodes.get(to);
    // Never reintroduce excluded, filtered or reassigned titles as discoveries.
    if (from === to || (!entry && (known.has(to) || !node))) return;
    const url = sourceUrl(to, node?.type);
    if (!entry && !url) return;
    const edges = graph.get(from) || new Map<string, Branch>();
    edges.set(to, { key: to, title: entry?.title || node?.title, label, entry, url });
    graph.set(from, edges);
  }
  for (const key of members.keys()) {
    for (const relation of nodes.get(key)?.relations || []) {
      const kind = relationKind(relation);
      if (relation.official === false || !Object.hasOwn(links, kind)) continue;
      const to = nodes.get(relation.key)?.key || relation.key;
      const [forward, reverse] = links[kind];
      add(key, to, forward);
      if (members.has(to)) add(to, key, reverse);
    }
  }
  const rows = group.entries.map(entry => {
    const key = identity(entry);
    const date = nodes.get(key)?.year || entry.releaseYear || entry.year || entry.startDate || entry.attributes?.startDate || entry.releaseDate;
    const year = Number(String(date).match(/^[12]\d{3}\b/)?.[0]) || 0;
    const edges = [...(graph.get(key)?.values() || [])];
    return { entry, id: entryId(entry), year, edges, medium: analyticsMedia(entry), status: statusOf(entry), score: scoreOf(entry) };
  });
  const rated = rows.filter(row => row.score).sort((a,b) => b.score - a.score);
  const related = [...new Map(rows.flatMap(row => row.edges.filter(edge => !edge.entry).map(edge => [edge.key, edge] as const))).values()];
  return { rows, rated, related };
}

export function franchiseHistory(group:Group,catalogue:Catalogue) {
  const aliases=catalogueAliases(catalogue);
  let plans=0, estimated=0, remaining=0;
  let first:LibraryEntry|undefined, last:LibraryEntry|undefined, lastUpdate=0;
  const estimates=new Map<string,number>();
  for(const entry of group.entries) {
    if(statusOf(entry)==='planned') {
      plans++;
      const minutes=remainingMinutes(entry,catalogue,aliases);
      if(minutes!==null) { estimated++; remaining+=minutes; estimates.set(entryId(entry),minutes); }
    } else if(validCompletionDate(entry.startedAt) && (!first || entry.startedAt<first.startedAt)) first=entry;
    const timestamp=Number(entry.updatedAt?.toMillis?.() ?? entry.updatedAt);
    if(timestamp>lastUpdate && Number.isFinite(new Date(timestamp).getTime())) {last=entry; lastUpdate=timestamp;}
  }
  return {first,last,lastUpdate,plans,estimated,remaining,estimates};
}

// Shared projections omit private journal and Steam fields. Only label a source
// when the saved breakdown agrees with the counted total.
export function timeOrigin(entry:LibraryEntry,time:Stats['times'][string]) {
  if(!time.minutes) return time.unknown ? time.basis : '';
  const kind=analyticsMedia(entry);
  if(kind==='anime') return (time.estimated?'Estimated · ':'')+time.basis+
    (time.skippedFillerEpisodes?' · '+time.skippedFillerEpisodes+' filler skipped':'');
  if(kind==='manga') return 'Logged reading time';
  if(kind==='vn') {
    const steam=entry.vnJournal?.steamPlaytime;
    if(steam?.include && steam.minutes===time.minutes) return steam.override?'Steam':'Steam matched total';
    return entry.vnJournal?'VN journal':'Logged playtime';
  }
  const source=entry.steamPlaytime;
  if(source?.mode==='steam' && source.minutes===time.minutes) return 'Steam';
  if(source?.mode==='manual' && source.manualMinutes===time.minutes) return 'Manual';
  if(source?.mode==='additional' && source.minutes+source.manualMinutes===time.minutes)
    return 'Steam '+exactTime(source.minutes)+' + manual '+exactTime(source.manualMinutes);
  return 'Logged playtime';
}
