import { catalogueAliases, mediaKey, resolveMemberships, titleFallback, type Catalogue } from './franchises';
import { animeFillerGuide, countFillerEpisodes, parseFillerEpisodes } from './anime-filler';
export type LibraryEntry = Record<string, any>;
export const finite = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
export const entryId = (entry: LibraryEntry) => String(entry.kitsuId || entry.id || '');
export const visualNovel = (entry: LibraryEntry) => (entry.mediaType || entry.attributes?.mediaType) === 'vn'
  || (entry.showType || entry.attributes?.showType) === 'Visual Novel' || entry.provider === 'vndb' || /^(?:vndb:)?v\d+$/i.test(entryId(entry));
export const mangaEntry = (entry: LibraryEntry) => ['manga', 'novel'].includes(entry.mediaType || entry.attributes?.mediaType) || entry.type === 'MANGA' || entry.attributes?.type === 'MANGA' || entryId(entry).startsWith('manga:');
export const gameEntry = (entry: LibraryEntry) => entry.mediaType === 'game' || entryId(entry).startsWith('game:');
export const analyticsMedia = (entry: LibraryEntry) => gameEntry(entry) ? 'game' : mangaEntry(entry) ? 'manga' : visualNovel(entry) ? 'vn' : 'anime';
export const validCompletionDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
export const statusOf = (entry: LibraryEntry) => {
  const status = typeof entry.status === 'string' ? entry.status.trim().toLowerCase() : '';
  return ({ planning: 'planned', on_hold: 'paused', reading: 'watching', playing: 'watching', replaying: 'watching' })[status] || status || 'planned';
};

export function gameBacklog(entries: LibraryEntry[]) {
  const planned: LibraryEntry[] = [];
  const paused: LibraryEntry[] = [];
  let started = 0;
  let completed = 0;
  for (const entry of entries) {
    if (!gameEntry(entry)) continue;
    const status = statusOf(entry);
    if (status === 'planned') planned.push(entry);
    if (status === 'paused') paused.push(entry);
    if (status === 'completed') completed++;
    if (status !== 'planned' || timeFor(entry).minutes > 0) started++;
  }
  return { planned, paused, started, completed };
}

// Retained exactly to make the previous official counter reproducible.
export function legacyGroup(title = '') {
  return String(title || '').toLowerCase().replace(/season \d+/g, '').replace(/\d+(st|nd|rd|th) season/g, '').replace(/the final season/g, '').replace(/part \d+/g, '').replace(/cour \d+/g, '').replace(/ ii/g, '').replace(/ iii/g, '').replace(/:\s*$/, '').replace(/[^a-z0-9]/g, '').trim();
}

export function suggestedGroup(title = '') {
  return titleFallback(title);
}

export function runtimeFor(entry: LibraryEntry, catalogue: Catalogue = {}, aliases = catalogueAliases(catalogue)) {
  const key = mediaKey(entry);
  const metadata = catalogue[aliases.get(key) || key] || catalogue[key];
  const film = String(metadata?.format || entry.showType || entry.attributes?.showType || '').toUpperCase() === 'MOVIE';
  const providerDuration = finite(metadata?.durationMinutes);
  const savedDuration = finite(entry.durationMinutes || entry.attributes?.episodeLength);
  const listedTotal = Math.floor(finite(metadata?.episodeCount) || finite(entry.totalEpisodes || entry.episodeCount || entry.attributes?.episodeCount) || (film ? 1 : 0));
  const fillerGuide = film || analyticsMedia(entry) !== 'anime' ? undefined : animeFillerGuide(metadata?.key || key, listedTotal);
  const duration = providerDuration || savedDuration || fillerGuide?.duration || 0;
  const total = listedTotal || fillerGuide?.total || 0;
  const source = providerDuration ? metadata.runtimeSource || 'Catalogue' : savedDuration ? 'Saved metadata' : fillerGuide ? 'AniList' : '';
  const sourceKey = metadata?.key || key;
  const sourceUrl = providerDuration ? metadata.runtimeSourceUrl || (sourceKey.startsWith('anilist:') ? `https://anilist.co/anime/${sourceKey.slice(8)}` : `https://kitsu.app/anime/${sourceKey.replace('kitsu:', '')}`)
    : !savedDuration && fillerGuide ? `https://anilist.co/anime/${fillerGuide.aniListId}` : '';
  return { duration, total, film, source, sourceUrl, fullMinutes: duration && total ? duration * total : null, status: metadata?.status || entry.attributes?.status || '', airedEpisodes: metadata?.airedEpisodes, fillerGuide };
}

export function timeFor(entry: LibraryEntry, repeats = false, catalogue: Catalogue = {}, aliases?: Map<string,string>) {
  if (gameEntry(entry)) {
    const minutes = Number.isSafeInteger(entry.playtimeMinutes) && entry.playtimeMinutes > 0 ? entry.playtimeMinutes : 0;
    return { duration: 0, total: 0, film: false, sourceUrl: '', fullMinutes: null, status: '',
      airedEpisodes: undefined, fillerGuide: undefined, minutes, episodes: 0, skippedFillerEpisodes: 0,
      estimated: false, unknown: !minutes && statusOf(entry) !== 'planned', missingDuration: false,
      source: minutes ? 'Logged playtime' : '', basis: minutes ? 'Logged playtime' : 'No playtime logged' };
  }
  const runtime = runtimeFor(entry, catalogue, aliases);
  if (mangaEntry(entry) || visualNovel(entry)) {
    const minutes = Math.round(finite(mangaEntry(entry) ? entry.readingTimeHours : entry.vnPlaytimeHours) * 60);
    const unknown = !minutes && statusOf(entry) !== 'planned';
    return { ...runtime, minutes, episodes: 0, skippedFillerEpisodes: 0, estimated: false, unknown, missingDuration: false, source: minutes ? (mangaEntry(entry) ? 'Logged time' : 'Logged playtime') : '',
      basis: minutes ? 'Logged hours' : mangaEntry(entry) ? 'Reading time not tracked' : 'No playtime logged' };
  }
  const progress = Math.floor(finite(entry.watchedEpisodes));
  const unfinished = ['RELEASING', 'NOT_YET_RELEASED', 'current', 'upcoming'].includes(runtime.status);
  let counted = statusOf(entry) === 'completed' && runtime.total && !unfinished ? runtime.total : runtime.total ? Math.min(progress, runtime.total) : progress;
  if (['NOT_YET_RELEASED', 'upcoming'].includes(runtime.status)) counted = 0;
  if (unfinished && typeof runtime.airedEpisodes === 'number') counted = Math.min(counted, runtime.airedEpisodes);
  const repeatCount = repeats && runtime.total && !unfinished ? Math.floor(finite(entry.repeatCount)) : 0;
  const skipped = runtime.film ? [] : parseFillerEpisodes(entry.skippedAnimeFiller) || [];
  const skippedOnRewatches = entry.skipFillerOnRewatches === true ? repeatCount * countFillerEpisodes(skipped, runtime.total) : 0;
  const skippedFillerEpisodes = countFillerEpisodes(skipped, counted) + skippedOnRewatches;
  const episodes = counted + repeatCount * runtime.total - skippedFillerEpisodes;
  const missingDuration = !runtime.duration && episodes > 0;
  const unknown = missingDuration || (statusOf(entry) === 'completed' && !runtime.total && !progress) || (statusOf(entry) === 'completed' && unfinished && !progress && runtime.status !== 'NOT_YET_RELEASED');
  return { ...runtime, minutes: episodes * runtime.duration, episodes, skippedFillerEpisodes, estimated: !runtime.film && episodes > 0 && runtime.duration > 0, unknown, missingDuration, basis: runtime.duration ? `${episodes} ${episodes === 1 ? 'episode' : 'episodes'} × ${runtime.duration} min${runtime.source ? ` · ${runtime.source}` : ''}` : 'Runtime unavailable' };
}

export function exactTime(minutes: number) {
  const rounded = Math.round(finite(minutes));
  const h = Math.floor(rounded / 60), m = rounded % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}

// Only catalogue IDs establish equality. A title match can prompt review but never removes a row.
export function statsLibrary(source: LibraryEntry[], catalogue: Catalogue = {}, aliases = catalogueAliases(catalogue)) {
  const groups = new Map<string, LibraryEntry[]>();
  let completedAnimeListings = 0;
  for (const entry of source) {
    if (entry.hiddenFromStats || entry.linkedVnId) continue;
    const media = analyticsMedia(entry);
    if (media === 'anime' && statusOf(entry) === 'completed') completedAnimeListings++;
    const id = entryId(entry);
    const raw = mediaKey(entry);
    const key = media === 'anime' && /^(kitsu|mal):[1-9]\d*$/.test(raw) ? aliases.get(raw) || raw : raw;
    const trusted = /^(?:(?:anilist|mal|kitsu):[1-9]\d*|v[1-9]\d*|game:steam:[1-9]\d*)$/.test(key);
    const identity = media + ':' + (trusted ? key : 'row:' + (id || groups.size));
    const group = groups.get(identity);
    if (group) group.push(entry);
    else groups.set(identity, [entry]);
  }
  const updated = (e: LibraryEntry) => {
    const value = e.updatedAt;
    if (typeof value?.toMillis === 'function') return value.toMillis();
    if (typeof value?.seconds === 'number') return value.seconds * 1000 + (value.nanoseconds || 0) / 1e6;
    return typeof value === 'number' ? value : Date.parse(value) || 0;
  };
  const rated = (e: LibraryEntry) => Number(e.score > 0 && e.score <= 10);
  const entries: LibraryEntry[] = [];
  const duplicates: LibraryEntry[][] = [];
  for (const group of groups.values()) {
    if (group.length > 1) {
      group.sort((a,b) => updated(b)-updated(a) || rated(b)-rated(a) || entryId(a).localeCompare(entryId(b)));
      duplicates.push(group);
    }
    entries.push(group[0]);
  }
  return { entries, duplicates, completedAnimeListings };
}

export function reviewMatches(entries: LibraryEntry[]) {
  const names = new Map<string, LibraryEntry[]>();
  for (const row of entries) {
    if (analyticsMedia(row) !== 'anime') continue;
    const name = String(row.title || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    if (!name) continue;
    const rows = names.get(name) || [];
    rows.push(row);
    names.set(name,rows);
  }
  return [...names.values()].filter(rows => rows.length > 1 &&
    rows.some(row => /^kitsu:/.test(mediaKey(row))) && rows.some(row => /^anilist:/.test(mediaKey(row))));
}

export function analyze(entries: LibraryEntry[], overrides: Record<string, string> = {}, repeats = false, options: { catalogue?: Catalogue; grouping?: 'franchise' | 'universe' } = {}) {
  const aliases = catalogueAliases(options.catalogue || {});
  const library = statsLibrary(entries, options.catalogue, aliases);
  entries = library.entries;
  const memberships = resolveMemberships(entries, options.catalogue, aliases);
  const universe = options.grouping !== 'franchise';
  // An explicit assignment can join an existing group, but ambiguous names
  // must never silently merge unrelated catalogue identities.
  const targets = new Map<string, { key: string; name: string } | null>();
  for (const membership of Object.values(memberships)) {
    const name = universe ? membership.universe : membership.franchise;
    const key = universe ? membership.universeKey : membership.franchiseKey;
    for (const alias of universe ? [name, membership.franchise] : [name]) {
      const label = alias.trim().toLowerCase();
      if (!targets.has(label)) targets.set(label, { key, name });
      else if (targets.get(label)?.key !== key) targets.set(label, null);
    }
  }
  const groups = new Map<string, { id: string; name: string; entries: LibraryEntry[]; minutes: number; unknownTimeCount: number; completed: number; scores: number[]; franchises: string[]; minutesByMedia: Partial<Record<ReturnType<typeof analyticsMedia>, number>> }>();
  const times: Record<string, ReturnType<typeof timeFor>> = {};
  const statuses: Record<string, number> = { watching: 0, completed: 0, planned: 0, paused: 0, dropped: 0 };
  const buckets = Array.from({ length: 10 }, () => [] as LibraryEntry[]);
  const years: Record<string, { entries: LibraryEntry[]; minutes: number }> = {};
  const genres: Record<string, { count: number; minutes: number }> = {};
  let minutes = 0, gameMinutes = 0, completedGames = 0, missingGameTime = 0, episodes = 0, chaptersRead = 0, estimatedTitles = 0, missingVnTime = 0, missingAnimeTime = 0, runtimeKnown = 0, runtimeTotal = 0;
  const completedAnimeListings = entries.filter(e => analyticsMedia(e) === 'anime' && statusOf(e) === 'completed');
  const scores: number[] = [];
  let undatedCompleted = 0;
  for (const entry of entries) {
    const media = analyticsMedia(entry);
    const time = timeFor(entry, repeats, options.catalogue, aliases);
    times[entryId(entry)] = time;
    minutes += time.minutes;
    episodes += time.episodes;
    if (mangaEntry(entry)) chaptersRead += Math.floor(finite(entry.watchedEpisodes));
    estimatedTitles += Number(time.estimated);
    if (media === 'anime') { runtimeTotal++; runtimeKnown += Number(time.duration > 0); missingAnimeTime += Number(time.unknown); }
    missingVnTime += Number(visualNovel(entry) && !finite(entry.vnPlaytimeHours) && statusOf(entry) !== 'planned');
    const status = statusOf(entry);
    if (media === 'game') {
      gameMinutes += time.minutes;
      completedGames += Number(status === 'completed');
      missingGameTime += Number(time.unknown);
    }
    statuses[status] = (statuses[status] || 0) + 1;
    const score = finite(entry.score);
    if (score > 0 && score <= 10) { scores.push(score); buckets[Math.max(0, Math.ceil(score) - 1)].push(entry); }
    const membership = memberships[entryId(entry)];
    const custom = (entry.franchiseName ?? overrides[entryId(entry)])?.trim();
    const target = custom && targets.get(custom.toLowerCase());
    const name = target?.name || custom || (universe ? membership.universe : membership.franchise);
    const key = target?.key || (custom ? `custom:${custom.toLowerCase()}` : universe ? membership.universeKey : membership.franchiseKey);
    const group = groups.get(key) || { id: key, name, entries: [], minutes: 0, unknownTimeCount: 0, completed: 0, scores: [], franchises: [], minutesByMedia: {} };
    if (!group.franchises.includes(membership.franchise)) group.franchises.push(membership.franchise);
    group.minutesByMedia[media] = (group.minutesByMedia[media] || 0) + time.minutes;
    group.entries.push(entry); group.minutes += time.minutes; group.unknownTimeCount += Number(time.unknown); group.completed += Number(status === 'completed');
    if (score > 0 && score <= 10) group.scores.push(score);
    groups.set(key, group);
    for (const genre of new Set<string>(Array.isArray(entry.genres) ? entry.genres : [])) {
      const row = genres[genre] || { count: 0, minutes: 0 };
      row.count++; row.minutes += time.minutes; genres[genre] = row;
    }
    if (status === 'completed') {
      if (validCompletionDate(entry.completedAt)) {
        const year = entry.completedAt.slice(0, 4);
        const row = years[year] || { entries: [], minutes: 0 }; row.entries.push(entry); row.minutes += time.minutes; years[year] = row;
      } else undatedCompleted++;
    }
  }
  scores.sort((a, b) => a - b);
  const mean = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const median = scores.length ? (scores[Math.floor((scores.length - 1) / 2)] + scores[Math.ceil((scores.length - 1) / 2)]) / 2 : 0;
  return { ...library, minutes, gameMinutes, completedGames, missingGameTime, episodes, chaptersRead, estimatedTitles, missingVnTime, missingAnimeTime, runtimeKnown, runtimeTotal, times, statuses, buckets, years, genres, undatedCompleted, mean, median, rated: scores.length, completedAnime: completedAnimeListings.length, completedVns: entries.filter(e => visualNovel(e) && statusOf(e) === 'completed').length, completedManga: entries.filter(e => mangaEntry(e) && statusOf(e) === 'completed').length, legacyCompletedGroups: new Set(completedAnimeListings.map(e => legacyGroup(e.title))).size, groups: [...groups.values()], memberships };
}

// Estimates are prospective only. Never add them to time invested.
export function remainingMinutes(entry:LibraryEntry, catalogue:Catalogue={}, aliases=catalogueAliases(catalogue)) {
  const kind=analyticsMedia(entry);
  if(kind==='anime') {
    const current=timeFor(entry,false,catalogue,aliases);
    if(!current.fullMinutes || (entry.nextAiringEpisode && current.status!=='FINISHED') ||
      ['RELEASING','NOT_YET_RELEASED','current','upcoming'].includes(current.status)) return null;
    const remaining=timeFor({...entry,status:'completed'},false,catalogue,aliases).minutes-current.minutes;
    return remaining>0 ? remaining : null;
  }
  if(kind==='vn') {
    const key=mediaKey(entry);
    const node=catalogue[aliases.get(key) || key];
    const length=finite(node?.estimatedLengthMinutes || entry.estimatedLengthMinutes || entry.attributes?.estimatedLengthMinutes);
    const progress=finite(entry.watchedEpisodes);
    if(length && progress<100) return Math.ceil(length*(100-progress)/100);
  }
  return null;
}

// Resolve both sides independently so personal grouping never moves a friend's entries.
export function sharedUniverses(mine:LibraryEntry[], theirs:LibraryEntry[], catalogue:Catalogue={}) {
  const groups=(entries:LibraryEntry[])=>analyze(entries,{},false,{catalogue,grouping:'universe'}).groups;
  const other=new Map(groups(theirs).map(group=>[group.id,group]));
  return groups(mine).flatMap(group=>{
    const match=other.get(group.id);
    if(!match || /^(custom:|local:|game:custom:)/.test(group.id) || !group.minutes || !match.minutes) return [];
    return [{id:group.id,name:match.name,
      mine:group.minutesByMedia, theirs:match.minutesByMedia,
      partial:Boolean(group.unknownTimeCount || match.unknownTimeCount)}];
  });
}
