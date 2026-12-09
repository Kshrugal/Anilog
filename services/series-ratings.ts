import { familyFor, mediaKey, relationKind, type Catalogue } from './franchises';
import { cachedCatalogue, loadFranchiseCatalogue } from './franchise-catalogue';
import { createMediaCache } from './media-cache';

export const SERIES_RATING_KIND = 'series-rating';
type AnimeSeries = { key: string; title: string };
const seriesCache = createMediaCache<AnimeSeries | null>({ ttlMs: 24 * 60 * 60_000, maxEntries: 250 });

export function reviewedAnimeSeries(entry: Record<string, any>): AnimeSeries | null {
  const titles = [entry.title, entry.canonicalTitle, entry.attributes?.canonicalTitle,
    ...Object.values(entry.titles || entry.attributes?.titles || {})].filter((value): value is string => typeof value === 'string');
  const family = familyFor(titles);
  return family ? { key: `family:${family.id}`, title: family.name } : null;
}

export async function resolveAnimeSeries(entry: Record<string, any>): Promise<AnimeSeries | null> {
  const reviewed = reviewedAnimeSeries(entry);
  if (reviewed) return reviewed;
  const id = mediaKey(entry);
  if (!/^(?:anilist|kitsu):[1-9]\d*$/.test(id)) return null;
  return seriesCache.get(id, async () => {
    let catalogue: Catalogue = cachedCatalogue();
    const find = (key: string) => catalogue[key] || Object.values(catalogue).find(node => node.aliases?.includes(key));
    const visited = new Set<string>();
    let key = id;
    // Follow the official anime prequel chain to a stable root shared by every season.
    for (let depth = 0; depth < 16; depth++) {
      if (!find(key)?.fetchedAt) catalogue = await loadFranchiseCatalogue([{ kitsuId: key }]);
      const node = find(key);
      if (!node || node.type !== 'ANIME' || !/^anilist:[1-9]\d*$/.test(node.key) || visited.has(node.key)) return null;
      const family = reviewedAnimeSeries({ title: node.title, titles: node.titles });
      if (family) return family;
      visited.add(node.key);
      const links = (node.relations || []).filter(relation => relation.official !== false && find(relation.key)?.type === 'ANIME');
      const prequels = [...new Set(links.filter(relation => relationKind(relation) === 'PREQUEL').map(relation => find(relation.key).key))];
      if (prequels.length > 1) return null;
      if (!prequels.length) {
        return depth > 0 || links.some(relation => relationKind(relation) === 'SEQUEL') ? { key: node.key, title: node.title } : null;
      }
      key = prequels[0];
    }
    return null;
  });
}

export function seriesRatingPath(appId: string, uid: string, seriesKey: string) {
  return `artifacts/${appId}/privateUsers/${uid}/journal/${SERIES_RATING_KIND}:${seriesKey}`;
}

export const validSeriesScore = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value * 2) && value >= 0.5 && value <= 10;
