import { mangaIdentity, mediaKey, resolveMemberships, sourceUrl, titleFallback, type Catalogue } from './franchises';
export type LibraryEntry = Record<string, any>;
export const finite = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
export const entryId = (entry: LibraryEntry) => String(entry.kitsuId || entry.id || '');
export const visualNovel = (entry: LibraryEntry) => (entry.mediaType || entry.attributes?.mediaType) === 'vn'
  || (entry.showType || entry.attributes?.showType) === 'Visual Novel' || entry.provider === 'vndb' || /^v\d+$/i.test(entryId(entry));
export const mangaEntry = mangaIdentity;
export const statusOf = (entry: LibraryEntry) => {
  const status = typeof entry.status === 'string' ? entry.status.trim().toLowerCase() : '';
  return ({ planning: 'planned', on_hold: 'paused', reading: 'watching' })[status] || status || 'planned';
};

// Retained exactly to make the previous official counter reproducible.
export function legacyGroup(title = '') {
  return String(title || '').toLowerCase().replace(/season \d+/g, '').replace(/\d+(st|nd|rd|th) season/g, '').replace(/the final season/g, '').replace(/part \d+/g, '').replace(/cour \d+/g, '').replace(/ ii/g, '').replace(/ iii/g, '').replace(/:\s*$/, '').replace(/[^a-z0-9]/g, '').trim();
}

export function suggestedGroup(title = '') {
  return titleFallback(title);
}

export function runtimeFor(entry: LibraryEntry, catalogue: Catalogue = {}) {
  const key = mediaKey(entry);
  const metadata = catalogue[key] || Object.values(catalogue).find(node => node.aliases?.includes(key));
  const film = String(metadata?.format || entry.showType || entry.attributes?.showType || '').toUpperCase() === 'MOVIE';
  const providerDuration = finite(metadata?.durationMinutes);
  const savedDuration = finite(entry.durationMinutes || entry.attributes?.episodeLength);
  const duration = providerDuration || savedDuration;
  const total = Math.floor(finite(metadata?.episodeCount) || finite(entry.totalEpisodes || entry.episodeCount || entry.attributes?.episodeCount) || (film ? 1 : 0));
  const source = providerDuration ? metadata.runtimeSource || 'Catalogue' : savedDuration ? 'Saved metadata' : '';
  const sourceKey = metadata?.key || key;
  return { duration, total, film, source, sourceUrl: providerDuration ? metadata.runtimeSourceUrl || (sourceKey.startsWith('anilist:') ? `https://anilist.co/anime/${sourceKey.slice(8)}` : `https://kitsu.app/anime/${sourceKey.replace('kitsu:', '')}`) : '', fullMinutes: duration && total ? duration * total : null, status: metadata?.status || entry.attributes?.status || '', airedEpisodes: metadata?.airedEpisodes };
}

export function timeFor(entry: LibraryEntry, repeats = false, catalogue: Catalogue = {}) {
  const manga = mangaEntry(entry);
  if (manga || visualNovel(entry)) {
    const minutes = finite(manga ? entry.readingTimeHours : entry.vnPlaytimeHours) * 60;
    const progress = manga ? mangaChapters(entry, catalogue) : { chapters: 0, chapterTotal: 0, chapterSource: '' };
    const sourceLink = progress.chapterSource === 'AniList catalogue' ? sourceUrl(mediaKey(entry), 'MANGA') : '';
    return { ...progress, minutes, episodes: 0, duration: 0, total: progress.chapterTotal, film: false, fullMinutes: null, estimated: false,
      unknown: !manga && !minutes && statusOf(entry) !== 'planned', missingDuration: false, source: minutes ? (manga ? 'Logged time' : 'Logged playtime') : '', sourceUrl: sourceLink,
      basis: minutes ? 'Logged hours' : manga ? 'Tracked by chapter' : 'No playtime logged' };
  }
  const runtime = runtimeFor(entry, catalogue);
  const progress = Math.floor(finite(entry.watchedEpisodes));
  const unfinished = ['RELEASING', 'NOT_YET_RELEASED', 'current', 'upcoming'].includes(runtime.status);
  let counted = statusOf(entry) === 'completed' && runtime.total && !unfinished ? runtime.total : runtime.total ? Math.min(progress, runtime.total) : progress;
  if (['NOT_YET_RELEASED', 'upcoming'].includes(runtime.status)) counted = 0;
  if (unfinished && typeof runtime.airedEpisodes === 'number') counted = Math.min(counted, runtime.airedEpisodes);
  const repeatEpisodes = repeats && runtime.total && !unfinished ? Math.floor(finite(entry.repeatCount)) * runtime.total : 0;
  const episodes = counted + repeatEpisodes;
  const missingDuration = !runtime.duration && episodes > 0;
  const unknown = missingDuration || (statusOf(entry) === 'completed' && !runtime.total && !progress) || (statusOf(entry) === 'completed' && unfinished && !progress && runtime.status !== 'NOT_YET_RELEASED');
  return { ...runtime, minutes: episodes * runtime.duration, episodes, chapters: 0, chapterTotal: 0, chapterSource: '', estimated: !runtime.film && episodes > 0 && runtime.duration > 0, unknown, missingDuration, basis: runtime.duration ? `${episodes} ${episodes === 1 ? 'episode' : 'episodes'} × ${runtime.duration} min${runtime.source ? ` · ${runtime.source}` : ''}` : 'Runtime unavailable' };
}

function mangaChapters(entry: LibraryEntry, catalogue: Catalogue) {
  const metadata = catalogue[mediaKey(entry)];
  const status = metadata?.status || entry.attributes?.status;
  const openEnded = ['RELEASING', 'NOT_YET_RELEASED', 'HIATUS'].includes(status);
  const catalogueTotal = finite(metadata?.chapterCount);
  const savedTotal = finite(entry.chapterCount) || finite(entry.attributes?.chapterCount) || finite(entry.totalEpisodes);
  const chapterTotal = openEnded ? 0 : Math.floor(catalogueTotal || savedTotal);
  return { chapters: Math.floor(finite(entry.watchedEpisodes)), chapterTotal, chapterSource: chapterTotal ? (catalogueTotal ? 'AniList catalogue' : 'Saved library total') : '' };
}

export function exactTime(minutes: number) {
  const rounded = Math.round(finite(minutes));
  const h = Math.floor(rounded / 60), m = rounded % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}

function countCompletedAnime(entries: LibraryEntry[], catalogue: Catalogue = {}) {
  const aliases = new Map<string, string>();
  for (const node of Object.values(catalogue)) {
    if (node.type === 'MANGA') continue;
    for (const alias of node.aliases || []) aliases.set(alias, node.key);
  }
  const unique = new Set<string>();
  let unidentified = 0;
  for (const entry of entries) {
    const id = entryId(entry);
    const aniListId = String(entry.anilistId || entry.attributes?.anilistId || '');
    if (!id && !/^\d+$/.test(aniListId)) {
      unidentified++;
      continue;
    }
    const key = mediaKey(entry);
    const saved = /^kitsu:/.test(key) && /^[1-9]\d*$/.test(aniListId) ? `anilist:${aniListId}` : key;
    unique.add(aliases.get(key) || saved);
  }
  return unique.size + unidentified;
}

export function analyze(entries: LibraryEntry[], overrides: Record<string, string> = {}, repeats = false, options: { catalogue?: Catalogue; grouping?: 'franchise' | 'universe' } = {}) {
  const memberships = resolveMemberships(entries, options.catalogue);
  const groups = new Map<string, { id: string; name: string; entries: LibraryEntry[]; minutes: number; chapters: number; unknownTimeCount: number; completed: number; scores: number[]; franchises: string[] }>();
  const times: Record<string, ReturnType<typeof timeFor>> = {};
  const statuses: Record<string, number> = { watching: 0, completed: 0, planned: 0, paused: 0, dropped: 0 };
  const buckets = Array.from({ length: 10 }, () => [] as LibraryEntry[]);
  const years: Record<string, { entries: LibraryEntry[]; minutes: number; chapters: number }> = {};
  const genres: Record<string, { count: number; minutes: number; chapters: number; mangaTitles: number }> = {};
  let minutes = 0, episodes = 0, chaptersRead = 0, estimatedTitles = 0, missingVnTime = 0, missingAnimeTime = 0, runtimeKnown = 0, runtimeTotal = 0;
  const completedAnimeListings = entries.filter(e => !visualNovel(e) && !mangaEntry(e) && statusOf(e) === 'completed');
  const scores: number[] = [];
  let undatedCompleted = 0;
  for (const entry of entries) {
    const manga = mangaEntry(entry);
    const vn = visualNovel(entry);
    const time = timeFor(entry, repeats, options.catalogue);
    times[entryId(entry)] = time;
    minutes += time.minutes;
    episodes += time.episodes;
    chaptersRead += time.chapters;
    estimatedTitles += Number(time.estimated);
    if (!vn && !manga) { runtimeTotal++; runtimeKnown += Number(time.duration > 0); missingAnimeTime += Number(time.unknown); }
    missingVnTime += Number(vn && !finite(entry.vnPlaytimeHours) && statusOf(entry) !== 'planned');
    const status = statusOf(entry);
    statuses[status] = (statuses[status] || 0) + 1;
    const score = finite(entry.score);
    if (score > 0 && score <= 10) { scores.push(score); buckets[Math.max(0, Math.ceil(score) - 1)].push(entry); }
    const membership = memberships[entryId(entry)];
    const custom = overrides[entryId(entry)]?.trim();
    const universe = options.grouping !== 'franchise';
    const name = custom || (universe ? membership.universe : membership.franchise);
    const key = custom ? `custom:${custom.toLocaleLowerCase()}` : universe ? membership.universeKey : membership.franchiseKey;
    const group = groups.get(key) || { id: key, name, entries: [], minutes: 0, chapters: 0, unknownTimeCount: 0, completed: 0, scores: [], franchises: [] };
    if (!group.franchises.includes(membership.franchise)) group.franchises.push(membership.franchise);
    group.entries.push(entry); group.minutes += time.minutes; group.chapters += time.chapters; group.unknownTimeCount += Number(time.unknown); group.completed += Number(status === 'completed');
    if (score > 0 && score <= 10) group.scores.push(score);
    groups.set(key, group);
    for (const genre of new Set<string>(Array.isArray(entry.genres) ? entry.genres : [])) {
      const row = genres[genre] || { count: 0, minutes: 0, chapters: 0, mangaTitles: 0 };
      row.count++; row.minutes += time.minutes; row.chapters += time.chapters; row.mangaTitles += Number(manga); genres[genre] = row;
    }
    if (status === 'completed') {
      const date = typeof entry.completedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.completedAt) ? new Date(`${entry.completedAt}T00:00:00Z`) : null;
      if (date && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === entry.completedAt) {
        const year = entry.completedAt.slice(0, 4);
        const row = years[year] || { entries: [], minutes: 0, chapters: 0 }; row.entries.push(entry); row.minutes += time.minutes; row.chapters += time.chapters; years[year] = row;
      } else undatedCompleted++;
    }
  }
  scores.sort((a, b) => a - b);
  const mean = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const median = scores.length ? (scores[Math.floor((scores.length - 1) / 2)] + scores[Math.ceil((scores.length - 1) / 2)]) / 2 : 0;
  return { minutes, episodes, chaptersRead, estimatedTitles, missingVnTime, missingAnimeTime, runtimeKnown, runtimeTotal, times, statuses, buckets, years, genres, undatedCompleted, mean, median, rated: scores.length, completedAnime: countCompletedAnime(completedAnimeListings, options.catalogue), completedAnimeListings: completedAnimeListings.length, completedVns: entries.filter(e => visualNovel(e) && statusOf(e) === 'completed').length, completedManga: entries.filter(e => mangaEntry(e) && statusOf(e) === 'completed').length, legacyCompletedGroups: new Set(completedAnimeListings.map(e => legacyGroup(e.title))).size, groups: [...groups.values()], memberships };
}

export function remainingAnime(entries: LibraryEntry[], catalogue: Catalogue = {}) {
  let minutes = 0, unknown = 0;
  for (const entry of entries.filter(e => !visualNovel(e) && !mangaEntry(e) && ['watching', 'paused', 'planned'].includes(statusOf(e)))) {
    const { total, duration } = runtimeFor(entry, catalogue);
    if (!total) { unknown++; continue; }
    const remaining = Math.max(0, total - finite(entry.watchedEpisodes));
    if (!remaining) continue;
    if (!duration) { unknown++; continue; }
    minutes += remaining * duration;
  }
  return { minutes, unknown };
}

export function remainingManga(entries: LibraryEntry[], catalogue: Catalogue = {}) {
  let chapters = 0, unknown = 0;
  for (const entry of entries) {
    if (!mangaEntry(entry) || !['watching', 'paused', 'planned'].includes(statusOf(entry))) continue;
    const { chapters: read, chapterTotal } = mangaChapters(entry, catalogue);
    if (chapterTotal) chapters += Math.max(0, chapterTotal - read);
    else unknown++;
  }
  return { chapters, unknown };
}
