import type { Catalogue } from './franchises';

export const PROFILE_STATUSES = ['all', 'watching', 'completed', 'planned', 'paused', 'dropped'];

export function profileMediaId(entry: any) {
  const id = String(entry.kitsuId || entry.vnId || entry.vndbId || entry.id || entry.attributes?.kitsuId || entry.attributes?.id || '');
  if (!/^\d+$/.test(id)) return id;
  const provider = entry.provider || entry.attributes?.provider;
  if (entry.mediaType === 'manga' || entry.attributes?.mediaType === 'manga' || entry.type === 'MANGA') return `manga:${id}`;
  if (provider === 'anilist') return `anilist:${id}`;
  if (provider === 'vndb' || entry.vnId || entry.vndbId || entry.mediaType === 'vn' || entry.showType === 'Visual Novel' || entry.attributes?.showType === 'Visual Novel') return `v${id}`;
  return id;
}

export function profileIsVn(entry: any) {
  return entry.mediaType === 'vn' || entry.showType === 'Visual Novel' || entry.attributes?.showType === 'Visual Novel' || /^(?:vndb:)?v\d+$/i.test(profileMediaId(entry));
}

export const isGameId = (id: string) => /^game:(?:steam:[1-9]\d*|catalogue:[a-z0-9-]+|custom:[a-f0-9-]{36})$/.test(id);

export function gameTime(minutes: number) {
  const safe = Number.isSafeInteger(minutes) && minutes > 0 ? minutes : 0;
  const hours = Math.floor(safe / 60), remainder = safe % 60;
  return hours ? `${hours}h${remainder ? ` ${remainder}m` : ''}` : `${remainder}m`;
}

export function profileMediaType(entry: any): 'anime' | 'manga' | 'vn' | 'game' {
  if (entry.mediaType === 'game' || isGameId(profileMediaId(entry))) return 'game';
  if (profileIsVn(entry)) return 'vn';
  if (['manga', 'novel'].includes(entry.mediaType || entry.attributes?.mediaType) || entry.type === 'MANGA' ||
    entry.attributes?.type === 'MANGA' || /^manga:\d+$/.test(profileMediaId(entry))) return 'manga';
  return 'anime';
}

export function profileStatus(status: string) {
  return ({ planning: 'planned', on_hold: 'paused', reading: 'watching' })[status] || status || 'planned';
}

export function profileEntry(entry: any) {
  const title = entry.title || entry.canonicalTitle || entry.attributes?.canonicalTitle || '';
  return {
    ...entry,
    title,
    canonicalTitle: entry.canonicalTitle || entry.attributes?.canonicalTitle || title,
    imageUrl: entry.imageUrl || entry.image || '',
    kitsuId: profileMediaId(entry),
    mediaType: profileMediaType(entry),
    status: profileStatus(entry.status),
  };
}

export function profileSearch(value: unknown) {
  return String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function updatedTime(value: any) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000 + (value.nanoseconds || 0) / 1e6;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  return Date.parse(value) || 0;
}

export const isLegacyCompareAnime = (entry: any) => profileMediaType(entry) === 'anime'
  && /^(?:kitsu:)?[1-9]\d*$/.test(profileMediaId(entry))
  && !/^[1-9]\d*$/.test(String(entry.anilistId || entry.attributes?.anilistId || ''));

type ComparisonEntry = ReturnType<typeof profileEntry>;
type CompareTitle = { key: string; mine: ComparisonEntry; theirs: ComparisonEntry; myScore: number | null; theirScore: number | null; gap: number | null };

export function compareProfileLibraries(mine: ComparisonEntry[], theirs: ComparisonEntry[], catalogue: Catalogue = {}) {
  const aliases = new Map<string, string | null>();
  for (const node of Object.values(catalogue)) {
    if (node.type !== 'ANIME' || !/^anilist:[1-9]\d*$/.test(node.key)) continue;
    for (const alias of node.aliases || []) {
      if (!/^(kitsu|mal):[1-9]\d*$/.test(alias)) continue;
      if (!aliases.has(alias)) aliases.set(alias, node.key);
      else if (aliases.get(alias) !== node.key) aliases.set(alias, null);
    }
  }
  function keyFor(entry: ComparisonEntry) {
    const media = profileMediaType(entry);
    const id = profileMediaId(entry);
    if (media === 'game') return isGameId(id) && !id.startsWith('game:custom:') ? id : '';
    if (media === 'vn') return /^(vndb:)?v[1-9]\d*$/i.test(id) ? `vn:${id.toLowerCase().replace(/^vndb:/, '')}` : '';
    const saved = String(entry.anilistId || entry.attributes?.anilistId || '');
    if (media === 'manga') {
      const numeric = /^(?:(?:manga|anilist):)?([1-9]\d*)$/.exec(id)?.[1] || saved;
      return /^[1-9]\d*$/.test(numeric) ? `manga:${numeric}` : '';
    }
    if (/^anilist:[1-9]\d*$/.test(id)) return id;
    if (/^[1-9]\d*$/.test(saved)) return `anilist:${saved}`;
    const providerId = /^[1-9]\d*$/.test(id) ? `kitsu:${id}` : id;
    return /^(kitsu|mal):[1-9]\d*$/.test(providerId) ? aliases.get(providerId) || providerId : '';
  }
  const scoreOf = (entry: ComparisonEntry) => {
    const score = typeof entry.score === 'number' || typeof entry.score === 'string' ? Number(entry.score) : 0;
    return Number.isFinite(score) && score > 0 && score <= 10 ? score : null;
  };
  function index(entries: ComparisonEntry[]) {
    const indexed = new Map<string, ComparisonEntry>();
    for (const entry of entries) {
      if (entry.hiddenFromStats || entry.linkedVnId) continue;
      const key = keyFor(entry);
      if (!key) continue;
      const existing = indexed.get(key);
      const newer = existing ? updatedTime(entry.updatedAt) - updatedTime(existing.updatedAt) : 0;
      if (!existing || newer > 0 || (newer === 0 && scoreOf(entry) !== null && scoreOf(existing) === null)) indexed.set(key, entry);
    }
    return indexed;
  }
  const yours = index(mine);
  const other = index(theirs);
  const titles: CompareTitle[] = [];
  let scoreGap = 0, ratedTogether = 0;
  for (const [key, otherEntry] of other) {
    const yourEntry = yours.get(key);
    if (!yourEntry) continue;
    const myScore = scoreOf(yourEntry);
    const theirScore = scoreOf(otherEntry);
    const gap = myScore !== null && theirScore !== null ? Math.abs(myScore - theirScore) : null;
    if (gap !== null) { scoreGap += gap; ratedTogether++; }
    titles.push({ key, mine: yourEntry, theirs: otherEntry, myScore, theirScore, gap });
  }
  // Hidden owner records must not surface as suggestions for titles already played.
  const suppressed = new Set(mine.filter(e=>e.hiddenFromStats || e.linkedVnId).map(keyFor));
  const picks = [...other].filter(([key, entry]) => !yours.has(key) && !suppressed.has(key) && (scoreOf(entry) || 0) >= 8)
    .map(([, entry]) => entry).sort((a,b) => scoreOf(b) - scoreOf(a));
  return { titles, picks, ratedTogether, meanGap: ratedTogether ? scoreGap / ratedTogether : null };
}

export function profileLibrary(entries: any[], media = 'all', status = 'all', search = '', sort = 'updated') {
  const needle = profileSearch(search);
  const counts=Object.fromEntries(PROFILE_STATUSES.map(key=>[key,0]));
  const items=entries.filter(entry=>{
    if (media!=='all' && profileMediaType(entry)!==media) return false;
    if (needle && ![entry.title,entry.canonicalTitle,entry.attributes?.canonicalTitle,
      ...Object.values(entry.titles || entry.attributes?.titles || {})].some(title=>profileSearch(title).includes(needle))) return false;
    const key=['playing','replaying'].includes(entry.status)?'watching':profileStatus(entry.status);
    counts.all++;
    if (key!=='all' && Object.hasOwn(counts,key)) counts[key]++;
    return status==='all' || key===status;
  });
  const title = (entry: any) => String(entry.title || entry.canonicalTitle || entry.attributes?.canonicalTitle || '');
  if (sort!=='none') items.sort((a, b) => {
    const difference = sort === 'title' ? title(a).localeCompare(title(b)) : sort === 'score' ? (Number(b.score) || 0) - (Number(a.score) || 0) : updatedTime(b.updatedAt) - updatedTime(a.updatedAt);
    return difference || title(a).localeCompare(title(b)) || profileMediaId(a).localeCompare(profileMediaId(b));
  });
  return { items, counts };
}

export function profileProgress(entry: any) {
  const type = profileMediaType(entry);
  if (type === 'game') return `${gameTime(entry.playtimeMinutes)} played`;
  const total = type === 'vn' ? 100 : Math.max(0, Number(entry.totalEpisodes || entry.chapterCount || entry.episodeCount || entry.attributes?.chapterCount || entry.attributes?.episodeCount) || 0);
  const progress = Math.max(0, Number(entry.watchedEpisodes) || 0);
  const current = total ? Math.min(total, progress) : progress;
  if (type === 'vn') return `${current}% read`;
  if (type === 'manga') return total ? `${current} / ${total} chapters` : `${current} ${current === 1 ? 'chapter' : 'chapters'} read`;
  return `${current} / ${total || '?'} eps`;
}

// A neutral prior limits how far a handful of scores can move the estimate.
export function scoreAgreement(meanGap:number|null, count:number) {
  if(meanGap===null || count<3) return null;
  const raw=100-10*meanGap;
  return Math.round((raw*count+50*5)/(count+5));
}
