import { entryId, finite, mangaEntry, statusOf, visualNovel, type LibraryEntry } from './analytics';
import { mediaKey, relationKind, resolveMemberships, type Catalogue } from './franchises';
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

function scoreSummary(entries: LibraryEntry[]) {
  const ratings = entries.map(tasteScore).filter(Boolean);
  return { rated: ratings.length, mean: ratings.length ? ratings.reduce((sum, score) => sum + score, 0) / ratings.length : null };
}

export function tasteRatingAverages(entries: LibraryEntry[]) {
  return new Map(tasteMedia.map(({ id }) => [id, scoreSummary(entries.filter(entry => mediaType(entry) === id)).mean]));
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
    const active = saved.filter(started);
    return { id, label, saved, started: active.length, ...scoreSummary(saved),
      dropped: active.filter(entry => statusOf(entry) === 'dropped').length };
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

const reviewedAdaptations = [
  { source: 'v2002', adaptation: 'anilist:9253', reference: 'https://steinsgate.jp/' },
  { source: 'v4', adaptation: 'anilist:2167', reference: 'https://www.tbs.co.jp/tbs-ch/item/a0461/' },
];

export function tasteFranchises(entries: LibraryEntry[], catalogue: Catalogue) {
  const memberships = resolveMemberships(entries, catalogue);
  const groups = new Map<string, { key: string; name: string; representative: string; count: number }>();
  for (const entry of entries) {
    if (!started(entry) && !tasteScore(entry)) continue;
    const membership = memberships[entryId(entry)];
    if (!membership) continue;
    const key = membership.franchiseKey;
    const group = groups.get(key) || { key, name: membership.franchise, representative: entryId(entry), count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  const options = [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { memberships, options };
}

function median(values: number[]) {
  const sorted = values.sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function tasteStories(entries: LibraryEntry[], format: string, catalogue: Catalogue,
  memberships: ReturnType<typeof tasteFranchises>['memberships'], characterMatches: Record<string, string[]> = {}) {
  const aliases = new Map<string, string>();
  for (const node of Object.values(catalogue)) {
    for (const alias of node.aliases || []) aliases.set(alias, node.key);
  }
  const canonical = (key: string) => aliases.get(key) || key;
  const library = new Map<string, LibraryEntry>();
  for (const entry of entries) {
    if (!started(entry)) continue;
    const key = canonical(tasteKeys(entry).at(-1) || mediaKey(entry));
    const previous = library.get(key);
    if (!previous || (tasteScore(entry) > 0 && !tasteScore(previous))) library.set(key, entry);
  }
  const labelled = [...library].map(([key, entry]) => ({
    key, entry, medium: mediaType(entry), score: tasteScore(entry),
    group: memberships[entryId(entry)]?.franchiseKey || key,
  }));
  const scoped = labelled.filter(item => format === 'all' || item.medium === format);
  const byMedium = new Map<Medium, Map<string, number[]>>();
  for (const item of scoped) {
    if (!item.score) continue;
    const groups = byMedium.get(item.medium) || new Map<string, number[]>();
    const ratings = groups.get(item.group) || [];
    ratings.push(item.score);
    groups.set(item.group, ratings);
    byMedium.set(item.medium, groups);
  }
  const groupMedians = new Map([...byMedium].map(([medium, groups]) =>
    [medium, [...groups].map(([key, ratings]) => ({ key, score: median(ratings) }))]));
  const baselines = new Map<string, { score: number; franchises: number } | null>();
  function baseline(item: typeof scoped[number]) {
    const key = `${item.medium}:${item.group}`;
    if (!baselines.has(key)) {
      const scores = (groupMedians.get(item.medium) || []).filter(group => group.key !== item.group).map(group => group.score);
      baselines.set(key, scores.length >= 3 ? { score: median(scores), franchises: scores.length } : null);
    }
    return baselines.get(key) ?? null;
  }

  const appearances = new Map<string, string[]>();
  for (const [character, titles] of Object.entries(characterMatches)) {
    for (const title of new Set(titles.map(canonical))) {
      const matches = appearances.get(title) || [];
      matches.push(character);
      appearances.set(title, matches);
    }
  }
  const characters = scoped.flatMap(item => {
    const matches = appearances.get(item.key);
    if (!matches) return [];
    const typical = baseline(item);
    const dropped = statusOf(item.entry) === 'dropped';
    const gap = typical && item.score ? typical.score - item.score : 0;
    return [{ ...item, matches, typical, dropped, gap }];
  }).sort((a, b) => Number(b.dropped) - Number(a.dropped) || b.gap - a.gap || b.matches.length - a.matches.length || a.key.localeCompare(b.key));
  const revisits = scoped.flatMap(item => {
    const repeats = Math.floor(finite(item.entry.repeatCount));
    if (!repeats) return [];
    const typical = baseline(item);
    return [{ ...item, repeats, typical, belowTypical: Boolean(item.score && typical && item.score <= typical.score - .5) }];
  }).sort((a, b) => b.repeats - a.repeats || Number(b.belowTypical) - Number(a.belowTypical) || a.key.localeCompare(b.key));

  const rated = new Map(labelled.filter(item => item.score).map(item => [item.key, item]));
  const candidates = [...reviewedAdaptations];
  for (const node of Object.values(catalogue)) {
    if (!rated.has(canonical(node.key))) continue;
    for (const relation of node.relations || []) {
      if (relation.official === false) continue;
      const kind = relationKind(relation);
      const reference = '';
      if (kind === 'SOURCE') candidates.push({ source: relation.key, adaptation: node.key, reference });
      if (kind === 'ADAPTATION') candidates.push({ source: node.key, adaptation: relation.key, reference });
    }
  }
  const seen = new Set<string>();
  const adaptations = candidates.flatMap(candidate => {
    const source = rated.get(canonical(candidate.source));
    const adaptation = rated.get(canonical(candidate.adaptation));
    if (!source || !adaptation || source.medium === adaptation.medium) return [];
    if (format !== 'all' && source.medium !== format && adaptation.medium !== format) return [];
    const key = [source.key, adaptation.key].sort().join('|');
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ key, source, adaptation, reference: candidate.reference, difference: adaptation.score - source.score }];
  }).sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference) || a.key.localeCompare(b.key));

  return { characters, adaptations, revisits };
}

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
