import { mangaEntry, statusOf, visualNovel, type LibraryEntry } from './analytics';
import { mediaKey } from './franchises';
import type { ProfileIdentity } from './profile-identity';

export const tasteMedia = [
  { id: 'anime', label: 'Anime' },
  { id: 'manga', label: 'Manga' },
  { id: 'vn', label: 'Visual novels' },
] as const;

export type TasteMetric = 'score' | 'drop' | 'favorite';
type Medium = typeof tasteMedia[number]['id'];

const minimumGroup = 4;
const minimumComparison = 3;
export const tasteThreshold: Record<TasteMetric, number> = { score: .5, drop: .15, favorite: .15 };

export function tasteScore(entry: LibraryEntry) {
  const score = Number(entry.score);
  return score > 0 && score <= 10 ? score : 0;
}

function tasteKeys(entry: LibraryEntry) {
  const key = mediaKey(entry);
  const aniListId = String(entry.anilistId || entry.attributes?.anilistId || '');
  return /^kitsu:/.test(key) && /^[1-9]\d*$/.test(aniListId) ? [key, `anilist:${aniListId}`] : [key];
}

function genreLabels(entry: LibraryEntry) {
  const tags: unknown[] = Array.isArray(entry.genres) ? entry.genres : [];
  return new Map(tags.filter((tag): tag is string => typeof tag === 'string' && !!tag.trim())
    .map(tag => [tag.trim().toLowerCase(), tag.trim()]));
}

function cohort(entries: LibraryEntry[], value: (entry: LibraryEntry) => number | null) {
  return entries.flatMap(entry => {
    const result = value(entry);
    return result === null ? [] : [{ entry, result }];
  });
}

function compareGenre(population: ReturnType<typeof cohort>, populationTotal: number, byGenre: Set<LibraryEntry>) {
  const matches = population.filter(item => byGenre.has(item.entry));
  const otherCount = population.length - matches.length;
  if (!matches.length || otherCount < minimumComparison) return null;
  const total = matches.reduce((sum, item) => sum + item.result, 0);
  return {
    matches, total, otherCount,
    expected: (populationTotal - total) / otherCount * matches.length,
  };
}

function combineComparisons(cohorts: ReturnType<typeof compareGenre>[]) {
  const covered = cohorts.filter(part => part !== null);
  const titles = covered.flatMap(part => part.matches);
  if (titles.length < minimumGroup) return null;
  const total = covered.reduce((sum, part) => sum + part.total, 0);
  const actual = total / titles.length;
  const baseline = covered.reduce((sum, part) => sum + part.expected, 0) / titles.length;
  return { titles, total, actual, baseline, delta: actual - baseline, otherCount: covered.reduce((sum, part) => sum + part.otherCount, 0) };
}

function mediaType(entry: LibraryEntry): Medium {
  return visualNovel(entry) ? 'vn' : mangaEntry(entry) ? 'manga' : 'anime';
}

function started(entry: LibraryEntry) {
  return ['watching', 'paused', 'completed', 'dropped'].includes(statusOf(entry)) || Number(entry.watchedEpisodes) > 0;
}

export function analyzeTaste(entries: LibraryEntry[], format: string, showcases?: ProfileIdentity['showcases']) {
  const favoriteKeys = new Set([
    ...(showcases?.anime || []).map(item => item.id),
    ...(showcases?.vn || []).map(item => item.id.replace(/^vndb:/, '')),
  ]);
  const keys = new Map(entries.map(entry => [entry, tasteKeys(entry)]));
  const favorites = new Set(entries.filter(entry => entry.favorite === true || keys.get(entry)?.some(key => favoriteKeys.has(key))));
  const partitions = tasteMedia.map(({ id, label }) => {
    const saved = entries.filter(entry => mediaType(entry) === id);
    const ratings = saved.map(tasteScore).filter(Boolean);
    const active = saved.filter(started);
    return { id, label, saved, started: active.length, rated: ratings.length,
      dropped: active.filter(entry => statusOf(entry) === 'dropped').length,
      mean: ratings.length ? ratings.reduce((sum, score) => sum + score, 0) / ratings.length : null };
  });
  const selected = partitions.filter(part => format === 'all' || part.id === format);
  const labels = new Map(entries.map(entry => [entry, genreLabels(entry)]));
  const groups = new Map<string, { name: string; titles: Set<LibraryEntry> }>();
  for (const { saved } of selected) {
    for (const entry of saved) {
      for (const [key, name] of labels.get(entry) || []) {
        const group = groups.get(key) || { name, titles: new Set<LibraryEntry>() };
        group.titles.add(entry);
        groups.set(key, group);
      }
    }
  }
  const value: Record<TasteMetric, (entry: LibraryEntry) => number | null> = {
    score: entry => tasteScore(entry) || null,
    drop: entry => statusOf(entry) === 'dropped' ? 1 : statusOf(entry) === 'completed' ? 0 : null,
    favorite: entry => favorites.has(entry) ? 1 : started(entry) || tasteScore(entry) ? 0 : null,
  };
  const populations = (metric: TasteMetric) => selected.map(({ id, saved }) => {
    const items = cohort(saved.filter(entry => labels.get(entry)?.size), value[metric]);
    return { id, items, total: items.reduce((sum, item) => sum + item.result, 0) };
  });
  const cohorts = { score: populations('score'), drop: populations('drop'), favorite: populations('favorite') };
  const genres = Array.from(groups, ([key, { name, titles }]) => {
    const compare = (metric: TasteMetric) => cohorts[metric].map(part => [part.id, compareGenre(part.items, part.total, titles)] as const);
    const score = compare('score');
    const drop = compare('drop');
    return {
      key, name, score: combineComparisons(score.map(([, part]) => part)),
      drop: combineComparisons(drop.map(([, part]) => part)),
      favorite: combineComparisons(compare('favorite').map(([, part]) => part)),
      scoreByMedium: new Map(score.map(([id, part]) => [id, combineComparisons([part])])),
      dropByMedium: new Map(drop.map(([id, part]) => [id, combineComparisons([part])])),
    };
  });
  const media = partitions.map(({ id, label, started, rated, dropped, mean }) => ({ id, label, started, rated, dropped, mean }));
  const plans = selected.flatMap(part => part.saved).filter(entry => {
    const release = entry.attributes?.status || entry.catalogueStatus;
    return statusOf(entry) === 'planned' && !started(entry) && !tasteScore(entry) && !favorites.has(entry)
      && release !== 'NOT_YET_RELEASED' && release !== 'upcoming';
  });
  return { media, genres, plans, keys, labels, favorites };
}

export type TasteGenre = ReturnType<typeof analyzeTaste>['genres'][number];

export function plannedTastePicks(model: ReturnType<typeof analyzeTaste>, characterMatches: Record<string, string[]> = {}) {
  const genres = new Map(model.genres.map(genre => [genre.key, genre]));
  const favorites = [...model.favorites];
  const appearances = new Map<string, string[]>();
  for (const [character, titles] of Object.entries(characterMatches)) {
    for (const title of titles) appearances.set(title, [...(appearances.get(title) || []), character]);
  }
  return model.plans.flatMap(entry => {
    const medium = mediaType(entry);
    const tags = model.labels.get(entry);
    const candidateGenres = Array.from(tags?.keys() || []).flatMap(key => genres.get(key) || []);
    const signals = candidateGenres.flatMap(genre => {
      const score = genre.scoreByMedium.get(medium);
      if (!score || score.delta < tasteThreshold.score) return [];
      return [{ name: genre.name, score, weight: score.delta * score.titles.length / (score.titles.length + minimumGroup) }];
    }).sort((a, b) => b.weight - a.weight);
    const risk = candidateGenres.flatMap(genre => {
      const drop = genre.dropByMedium.get(medium);
      return drop && drop.delta >= tasteThreshold.drop && drop.total >= 2 ? [{ name: genre.name, drop }] : [];
    }).sort((a, b) => b.drop.delta - a.drop.delta)[0];
    const characters = [...new Set(model.keys.get(entry)?.flatMap(key => appearances.get(key) || []))];
    const strongest = signals[0];
    const favorite = favorites.filter(pick => mediaType(pick) === medium).map(pick => {
      const pickTags = model.labels.get(pick);
      const shared = Array.from(tags?.keys() || []).filter(tag => pickTags?.has(tag));
      return { entry: pick, shared: shared.map(tag => tags?.get(tag) || tag), similarity: shared.length / Math.max(tags?.size || 0, pickTags?.size || 0, 1) };
    }).filter(pick => pick.shared.length >= 2 && pick.similarity >= .5)
      .sort((a, b) => b.similarity - a.similarity || tasteScore(b.entry) - tasteScore(a.entry))[0];
    if (!strongest && !favorite && !characters.length) return [];
    const rank = (strongest?.weight || 0) + (favorite?.similarity || 0) * .65 + (characters.length ? .85 : 0) - (risk?.drop.delta || 0);
    return [{ entry, medium, strongest, favorite, characters, risk, rank }];
  }).sort((a, b) => b.rank - a.rank || String(a.entry.title).localeCompare(String(b.entry.title)));
}
