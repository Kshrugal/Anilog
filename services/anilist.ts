import { createMediaCache } from './media-cache';

const ANILIST_API_URL = 'https://graphql.anilist.co';
const discoveryCache = createMediaCache<Awaited<ReturnType<typeof loadAniListDiscovery>>>({ ttlMs: 120_000, maxEntries: 4 });
const popularTitles = createMediaCache<ReturnType<typeof mapAniListMedia>[]>({ ttlMs: 15 * 60_000, maxEntries: 3 });

const MEDIA_FIELDS = `
  id
  idMal
  type
  title { romaji english native }
  synonyms
  description(asHtml: false)
  format
  status
  episodes
  chapters
  duration
  averageScore
  popularity
  genres
  coverImage { extraLarge large medium color }
  bannerImage
  season
  seasonYear
  startDate { year }
  siteUrl
`;

async function queryAniList(query: string, variables: Record<string, unknown> = {}, signal?: AbortSignal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(ANILIST_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: signal ? AbortSignal.any([controller.signal, signal]) : controller.signal,
    });
    const payload = await response.json();
    if (!response.ok || payload.errors?.length) {
      const message = payload.errors?.[0]?.message || `AniList request failed (${response.status})`;
      throw new Error(message);
    }
    return payload.data;
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('AniList took too long to respond. Please try again.', { cause: error });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function cleanDescription(description = '') {
  return String(description || '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&');
}

export function mapAniListMedia(media: any) {
  const mediaType = media.type === 'MANGA' ? 'manga' : 'anime';
  const id = `${mediaType === 'manga' ? 'manga' : 'anilist'}:${media.id}`;
  const chapterCount = mediaType === 'manga' && !['RELEASING', 'NOT_YET_RELEASED', 'HIATUS'].includes(media.status) ? media.chapters || 0 : 0;
  const title = media.title?.english || media.title?.romaji || media.title?.native || 'Unknown';
  const poster = media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium || '';
  return {
    id,
    provider: 'anilist',
    anilistId: media.id,
    mediaType,
    attributes: {
      canonicalTitle: title,
      idMal: media.idMal,
      artworkColor: media.coverImage?.color || undefined,
      titles: media.title,
      synonyms: media.synonyms || [],
      posterImage: { original: poster, large: poster, medium: media.coverImage?.medium || poster, small: media.coverImage?.medium || poster, tiny: media.coverImage?.medium || poster },
      coverImage: { original: media.bannerImage || poster, large: media.bannerImage || poster },
      episodeCount: media.episodes || 0,
      chapterCount,
      mediaType,
      episodeLength: media.duration || 0,
      averageRating: media.averageScore ? String(media.averageScore) : null,
      popularity: media.popularity || 0,
      synopsis: cleanDescription(media.description),
      showType: media.format || (mediaType === 'manga' ? 'Manga' : 'Anime'),
      status: media.status,
      genres: media.genres || [],
      season: media.season,
      seasonYear: media.seasonYear || media.startDate?.year,
      siteUrl: media.siteUrl,
      provider: 'anilist',
      anilistId: media.id,
      studios: media.studios?.nodes || [],
      rankings: media.rankings || [],
      nextAiringEpisode: media.nextAiringEpisode || null,
      trailer: media.trailer || null,
      externalLinks: media.externalLinks || [],
      streamingEpisodes: media.streamingEpisodes || [],
      relations: (media.relations?.edges || []).filter(edge=>edge?.node?.id && !edge.node.isAdult).map((edge: any) => ({
        relationType: edge.relationType,
        media: mapAniListMedia(edge.node),
      })),
      characters: (media.characters?.edges || []).map((edge: any) => ({
        role: edge.role,
        character: edge.node,
        voiceActor: edge.voiceActors?.[0] || null,
      })),
      recommendations: (media.recommendations?.nodes || [])
        .map((node: any) => node.mediaRecommendation)
        .filter(Boolean)
        .map(mapAniListMedia),
    },
  };
}

export async function getAniListMedia(id: string | number) {
  const key = String(id);
  const numericId = Number(key.replace(/^(?:anilist|manga):/, ''));
  const type = key.startsWith('manga:') ? 'MANGA' : 'ANIME';
  const data = await queryAniList(`query ($id: Int!, $type: MediaType!) {
    Media(id: $id, type: $type, isAdult: false) {
      ${MEDIA_FIELDS}
      studios(isMain: true) { nodes { id name siteUrl } }
      rankings { rank type format year season allTime context }
      nextAiringEpisode { airingAt timeUntilAiring episode }
      trailer { id site thumbnail }
      externalLinks { id site url type icon color }
      streamingEpisodes { title thumbnail url site }
      relations { edges { relationType node { isAdult ${MEDIA_FIELDS} } } }
      characters(sort: [ROLE, FAVOURITES_DESC], perPage: 12) {
        edges { role node { id name { full native } image { large medium } siteUrl } voiceActors(language: JAPANESE) { id name { full native } image { large medium } siteUrl } }
      }
      recommendations(sort: RATING_DESC, perPage: 8) { nodes { mediaRecommendation { ${MEDIA_FIELDS} } } }
    }
  }`, { id: numericId, type });
  if (!data.Media) throw new Error('AniList title not found.');
  return mapAniListMedia(data.Media);
}

export async function searchAniList(search: string, perPage = 20) {
  const data = await queryAniList(`query ($search: String!, $perPage: Int!) {
    Page(page: 1, perPage: $perPage) {
      media(search: $search, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { ${MEDIA_FIELDS} }
    }
  }`, { search, perPage });
  return (data.Page?.media || []).map(mapAniListMedia);
}

export async function searchAniListManga(search: string, perPage = 20) {
  const data = await queryAniList(`query ($search: String!, $perPage: Int!) {
    Page(page: 1, perPage: $perPage) {
      media(search: $search, type: MANGA, format_in: [MANGA, ONE_SHOT], isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { ${MEDIA_FIELDS} }
    }
  }`, { search, perPage });
  return (data.Page?.media || []).map(mapAniListMedia);
}

export async function searchAniListTitles(search: string, perPage = 20, signal?: AbortSignal) {
  const data = await queryAniList(`query ($search: String!, $perPage: Int!) {
    anime: Page(page: 1, perPage: $perPage) {
      media(search: $search, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { ${MEDIA_FIELDS} }
    }
    manga: Page(page: 1, perPage: $perPage) {
      media(search: $search, type: MANGA, format_in: [MANGA, ONE_SHOT], isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { ${MEDIA_FIELDS} }
    }
  }`, { search, perPage }, signal);
  return [...(data.anime?.media || []), ...(data.manga?.media || [])].map(mapAniListMedia);
}

export function getPopularAniListTitles(type: 'anime' | 'manga' | 'all') {
  return popularTitles.get(type, async () => {
    const scope = type === 'anime' ? 'ANIME' : type === 'manga' ? 'MANGA' : '';
    const animeQuery = scope === 'MANGA' ? '' : `anime: Page(perPage: 50) { media(type: ANIME, isAdult: false, sort: POPULARITY_DESC) { ${MEDIA_FIELDS} } }`;
    const mangaQuery = scope === 'ANIME' ? '' : `manga: Page(perPage: 50) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], isAdult: false, sort: POPULARITY_DESC) { ${MEDIA_FIELDS} } }`;
    const data = await queryAniList(`query { ${animeQuery} ${mangaQuery} }`);
    return [...(data.anime?.media || []), ...(data.manga?.media || [])].map(mapAniListMedia);
  });
}

export async function getAniListSeasonal(perPage = 20) {
  const now = new Date();
  const month = now.getMonth() + 1;
  const season = month <= 3 ? 'WINTER' : month <= 6 ? 'SPRING' : month <= 9 ? 'SUMMER' : 'FALL';
  const data = await queryAniList(`query ($season: MediaSeason!, $year: Int!, $perPage: Int!) {
    Page(page: 1, perPage: $perPage) {
      media(type: ANIME, season: $season, seasonYear: $year, isAdult: false, sort: [POPULARITY_DESC, SCORE_DESC]) { ${MEDIA_FIELDS} }
    }
  }`, { season, year: now.getFullYear(), perPage });
  return (data.Page?.media || []).map(mapAniListMedia);
}

export async function getAniListDiscovery(perPage = 10) {
  return discoveryCache.get(String(perPage), () => loadAniListDiscovery(perPage));
}

async function loadAniListDiscovery(perPage: number) {
  const data = await queryAniList(`query ($perPage: Int!) {
    trending: Page(page: 1, perPage: $perPage) { media(type: ANIME, isAdult: false, sort: [TRENDING_DESC, POPULARITY_DESC]) { ${MEDIA_FIELDS} } }
    airing: Page(page: 1, perPage: $perPage) { media(type: ANIME, status: RELEASING, isAdult: false, sort: [POPULARITY_DESC, SCORE_DESC]) { ${MEDIA_FIELDS} } }
    upcoming: Page(page: 1, perPage: $perPage) { media(type: ANIME, status: NOT_YET_RELEASED, isAdult: false, sort: [POPULARITY_DESC]) { ${MEDIA_FIELDS} } }
    rated: Page(page: 1, perPage: $perPage) { media(type: ANIME, isAdult: false, sort: [SCORE_DESC, POPULARITY_DESC]) { ${MEDIA_FIELDS} } }
  }`, { perPage });
  return {
    trending: (data.trending?.media || []).map(mapAniListMedia),
    airing: (data.airing?.media || []).map(mapAniListMedia),
    upcoming: (data.upcoming?.media || []).map(mapAniListMedia),
    rated: (data.rated?.media || []).map(mapAniListMedia),
  };
}

export async function getAniListAiringSchedule(start: Date, days = 7) {
  const startSeconds = Math.floor(start.getTime() / 1000);
  const endSeconds = startSeconds + (days * 24 * 60 * 60);
  // Fetch the full week in one GraphQL round trip. The previous sequential
  // pagination could leave mobile users staring at skeletons under rate limits.
  const data = await queryAniList(`query ($start: Int!, $end: Int!) {
    page1: Page(page: 1, perPage: 50) {
      airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
        id episode airingAt media { ${MEDIA_FIELDS} }
      }
    }
    page2: Page(page: 2, perPage: 50) {
      airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
        id episode airingAt media { ${MEDIA_FIELDS} }
      }
    }
    page3: Page(page: 3, perPage: 50) {
      airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
        id episode airingAt media { ${MEDIA_FIELDS} }
      }
    }
    page4: Page(page: 4, perPage: 50) {
      airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
        id episode airingAt media { ${MEDIA_FIELDS} }
      }
    }
  }`, { start: startSeconds, end: endSeconds });
  const schedule = [data.page1, data.page2, data.page3, data.page4]
    .flatMap(page => page?.airingSchedules || []);
  return schedule.map((slot: any) => ({
    id: slot.id,
    episode: slot.episode,
    airingAt: slot.airingAt,
    media: mapAniListMedia(slot.media),
  }));
}

export async function getAniListPersonalized(genres: string[], perPage = 18) {
  if (!genres.length) return [];
  const data = await queryAniList(`query ($genres: [String], $perPage: Int!) {
    Page(page: 1, perPage: $perPage) {
      media(type: ANIME, genre_in: $genres, isAdult: false, sort: [SCORE_DESC, POPULARITY_DESC]) { ${MEDIA_FIELDS} }
    }
  }`, { genres, perPage });
  return (data.Page?.media || []).map(mapAniListMedia);
}

function formatFuzzyDate(date: { year?: number; month?: number; day?: number } | null) {
  if (!date?.year) return null;
  return [date.year, date.month || 1, date.day || 1]
    .map((part, index) => index === 0 ? String(part) : String(part).padStart(2, '0'))
    .join('-');
}

export type AniListImportScope = 'anime' | 'manga' | 'both';

const importStatus: Record<string, string> = {
  CURRENT: 'watching',
  REPEATING: 'watching',
  COMPLETED: 'completed',
  PLANNING: 'planned',
  PAUSED: 'paused',
  DROPPED: 'dropped',
};

export async function getAniListUserLists(userName: string, scope: AniListImportScope) {
  const types = scope === 'both' ? ['anime', 'manga'] as const : [scope];
  const selections = types.map(type => `
    ${type}: MediaListCollection(userName: $userName, type: ${type.toUpperCase()}) {
      user { id name siteUrl }
      lists {
        entries {
          status
          score(format: POINT_10_DECIMAL)
          progress
          repeat
          notes
          private
          updatedAt
          startedAt { year month day }
          completedAt { year month day }
          media {
            id
            title { romaji english native }
            episodes
            chapters
            format
            status
            genres
            coverImage { extraLarge large medium }
          }
        }
      }
    }
  `);
  const data = await queryAniList(`query ($userName: String!) { ${selections.join('\n')} }`, { userName });
  if (types.some(type => !data[type]?.user)) return { user: undefined, entries: [] };
  return {
    user: data[types[0]].user,
    entries: types.flatMap(type => mapImportCollection(data[type], type)),
  };
}

function mapImportCollection(collection: any, mediaType: 'anime' | 'manga') {
  const rawEntries = (collection?.lists || []).flatMap((list: any) => list.entries || []);
  // A title may appear in both standard and custom lists. A private copy must
  // exclude that ID entirely, rather than exposing notes from another copy.
  const privateIds = new Set(rawEntries.filter((entry: any) => entry.private).map((entry: any) => entry.media?.id));
  const seenIds = new Set();
  const entries = rawEntries.filter((entry: any) => {
    const id = entry.media?.id;
    if (id == null || privateIds.has(id) || seenIds.has(id)) return false;
    seenIds.add(id);
    return true;
  });
  return entries.map((entry: any) => {
    const { id, attributes } = mapAniListMedia({ ...entry.media, type: mediaType.toUpperCase() });
    return {
      kitsuId: id,
      title: attributes.canonicalTitle,
      imageUrl: attributes.posterImage.original,
      totalEpisodes: mediaType === 'manga' ? attributes.chapterCount : attributes.episodeCount,
      status: importStatus[entry.status] || 'planned',
      watchedEpisodes: entry.progress || 0,
      score: entry.score || 0,
      notes: entry.notes || '',
      genres: attributes.genres,
      mediaType,
      showType: attributes.showType,
      provider: 'anilist',
      anilistId: entry.media.id,
      anilistUserName: collection.user.name,
      repeatCount: entry.repeat || 0,
      startedAt: formatFuzzyDate(entry.startedAt),
      completedAt: formatFuzzyDate(entry.completedAt),
      updatedAt: entry.updatedAt ? entry.updatedAt * 1000 : Date.now(),
    };
  });
}

export async function searchStudios(term: string, signal: AbortSignal) {
  const data = await queryAniList(`query ($term:String!) {
    Page(perPage:12) { studios(search:$term) { id name siteUrl } }
  }`, { term }, signal);
  return (data.Page?.studios || []).map((item: any) => ({
    id: String(item.id), title: item.name, url: 'https://anilist.co/studio/' + item.id,
  }));
}

const nextCache = createMediaCache<any[]>({ ttlMs: 15 * 60_000, maxEntries: 5 });
export function upcomingFor(ids: number[]) {
  return nextCache.get(ids.join(','), async () => {
    const data = await queryAniList(`query ($ids:[Int]) {
      Page(perPage:25) { media(id_in:$ids, type:ANIME, isAdult:false) {
        id nextAiringEpisode { episode airingAt }
        relations { edges { relationType node { id type isAdult status title { english romaji } coverImage { medium } } } }
      } }
    }`, { ids });
    return data.Page?.media || [];
  });
}

// Reverse lookup for Kitsu titles with an exact MAL or AniList mapping.
export async function mappedAnimePoster(id:number, byMal:boolean) {
  const field=byMal?'idMal':'id';
  const data=await queryAniList(`query ($id:Int!) {
    Media(${field}:$id, type:ANIME, isAdult:false) { id idMal coverImage { extraLarge large } }
  }`,{id});
  const media=data.Media;
  return media?.[field]===id ? media.coverImage?.extraLarge || media.coverImage?.large : '';
}
