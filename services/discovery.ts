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
    if (item.hiddenFromStats || item.status === 'planned') continue;
    const weight = item.status === 'dropped' ? -3 : (item.favorite ? 4 : 0) + (item.score ? Number(item.score) - 6 : 0);
    for (const genre of item.genres || []) if (typeof genre === 'string') weights.set(genre, (weights.get(genre) || 0) + weight);
  }
  return [...weights].filter(([, score]) => score > 0).sort((a,b) => b[1] - a[1]).map(([name]) => name);
}
export function rankPicks(library: Entry[], candidates: Entry[]) {
  const likes = library.filter(item => !item.hiddenFromStats && !['planned','dropped'].includes(item.status) && (item.favorite || item.score >= 8));
  const genres = signalGenres(library).slice(0, 10);
  const seen = new Set(library.filter(item => item.status !== 'planned').map(item => item.kitsuId || item.id));
  return candidates.flatMap(item => {
    const data = item.attributes || item;
    if (item.hiddenFromStats || seen.has(item.kitsuId || item.id)) return [];
    const overlap = genres.filter(genre => data.genres?.includes(genre));
    const family = item.franchiseName || item.franchise;
    const source = likes.find(other => family && family === (other.franchiseName || other.franchise))
      || likes.find(other => overlap.length && other.genres?.includes(overlap[0]));
    const same = family && source && family === (source.franchiseName || source.franchise);
    const why = same ? family : overlap.slice(0,2).join(' and ');
    const reason = why && source ? `${why} · Like ${source.title || source.canonicalTitle}`
      : why ? `${why} · Based on your ratings` : item.priority === 'high' ? 'High on your list' : '';
    return reason ? [{ item, reason, weight: (same ? 12 : 0) + (item.priority === 'high' ? 5 : 0) +
      overlap.reduce((sum, genre) => sum + 1 + (10 - genres.indexOf(genre)) / 10, 0) }] : [];
  }).sort((a,b) => b.weight - a.weight);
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
