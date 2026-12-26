import { profileEntry, profileMediaType, profileLibrary } from './profile';
import { nextProgress } from './tracking';

export function resumeQueue(entries: any[], media = 'all') {
  return profileLibrary(entries, media, 'watching').items.map(profileEntry).filter(entry => entry.mediaType === 'game' || nextProgress(entry) !== null);
}

export function homeStatusLabel(status: string, media = 'all') {
  if (status === 'all') return 'All titles';
  if (status === 'watching') return media === 'all' ? 'In progress' : media === 'anime' ? 'Watching' : media === 'game' ? 'Playing' : 'Reading';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function progressCommand(entry: any) {
  const mediaType = profileMediaType(entry);
  if (mediaType === 'game') return 'Log playtime';
  const next = nextProgress({ ...entry, mediaType });
  if (!next) return null;
  return mediaType === 'vn' ? `Log ${next.progress - Math.max(0, Number(entry.watchedEpisodes) || 0)}% read`
    : `Log ${mediaType === 'manga' ? 'chapter' : 'episode'} ${next.progress}`;
}

export function normalizeSavedViews(value: unknown) {
  if (!Array.isArray(value)) return [];
  const allowed = { statusFilter: ['all', 'watching', 'completed', 'planned', 'paused', 'dropped'], mediaFilter: ['all', 'anime', 'manga', 'vn', 'game'], collectionFilter: ['all', 'favorites', 'priority', 'unrated', 'stale'], sortBy: ['updated', 'score', 'title'], viewMode: ['grid', 'list', 'journal'] };
  return value.filter(view => view && ['number', 'string'].includes(typeof view.id) && typeof view.name === 'string' && view.config && Object.entries(allowed).every(([key, options]) => options.includes(view.config[key])) && typeof view.config.tagFilter === 'string').slice(-5).map(view => ({ id: view.id, name: view.name.slice(0, 100), config: { ...Object.fromEntries(Object.keys(allowed).map(key => [key, view.config[key]])), tagFilter: view.config.tagFilter.slice(0, 100) } }));
}

export function libraryStatusCounts(entries: any[], media = 'all') {
  return profileLibrary(entries, media, 'all', '', 'none').counts;
}


// AniList timestamps are seconds. A past slot isn't evidence that it aired.
export function airingHint(entry:any, now=Date.now(), next=entry.nextAiringEpisode ?? entry.attributes?.nextAiringEpisode) {
  if (profileMediaType(entry)!=='anime') return '';
  const episode = Number(next?.episode), at = Number(next?.airingAt)*1000;
  const watched = Number(entry.watchedEpisodes ?? 0), total = Number(entry.totalEpisodes);
  if (!Number.isSafeInteger(episode) || !Number.isSafeInteger(watched) || watched<0 ||
      episode<=watched || (total>0 && episode>total) || !Number.isFinite(at) || at<=now ||
      at-now>366*86400000) return '';
  const count = episode-watched-1;
  const date = new Date(at).toLocaleDateString(undefined, { month:'short',day:'numeric' });
  const state = count ? count+' episode'+(count===1?'':'s')+' behind' : watched ? 'Caught up' : 'Premiere';
  return state+' · Ep '+episode+' on '+date;
}
