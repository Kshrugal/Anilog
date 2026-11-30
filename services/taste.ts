import { mangaEntry, statusOf, visualNovel, type LibraryEntry } from './analytics';
import { mediaKey } from './franchises';
import type { ProfileIdentity } from './profile-identity';

export const tasteMedia = [
  { id: 'anime', label: 'Anime' },
  { id: 'manga', label: 'Manga' },
  { id: 'vn', label: 'Visual novels' },
] as const;

export function tasteScore(entry: LibraryEntry) {
  const score = Number(entry.score);
  return score > 0 && score <= 10 ? score : 0;
}

export function tasteKeys(entry: LibraryEntry) {
  const key = mediaKey(entry);
  const aniListId = String(entry.anilistId || entry.attributes?.anilistId || '');
  return /^kitsu:/.test(key) && /^[1-9]\d*$/.test(aniListId) ? [key, `anilist:${aniListId}`] : [key];
}

export function analyzeTaste(entries: LibraryEntry[], format: string, showcases?: ProfileIdentity['showcases']) {
  const favoriteKeys = new Set([
    ...(showcases?.anime || []).map(item => item.id),
    ...(showcases?.vn || []).map(item => item.id.replace(/^vndb:/, '')),
  ]);
  const mediaType = (entry: LibraryEntry) => visualNovel(entry) ? 'vn' : mangaEntry(entry) ? 'manga' : 'anime';
  const media = tasteMedia.map(({ id, label }) => {
    const saved = entries.filter(entry => mediaType(entry) === id);
    const scored = saved.map(tasteScore).filter(Boolean);
    const started = saved.filter(entry => ['watching', 'paused', 'completed', 'dropped'].includes(statusOf(entry)));
    const dropped = started.filter(entry => statusOf(entry) === 'dropped').length;
    return { id, label, count: saved.length, started: started.length, rated: scored.length, dropped, mean: scored.length ? scored.reduce((sum, score) => sum + score, 0) / scored.length : null };
  });
  const selected = entries.filter(entry => format === 'all' || mediaType(entry) === format);
  const rated = selected.filter(entry => tasteScore(entry) > 0);
  const high = rated.filter(entry => tasteScore(entry) >= 8).sort((a, b) => tasteScore(b) - tasteScore(a));
  const low = rated.filter(entry => tasteScore(entry) <= 5).sort((a, b) => tasteScore(a) - tasteScore(b));
  const drops = selected.filter(entry => statusOf(entry) === 'dropped');
  const picks = selected.filter(entry => entry.favorite === true || tasteKeys(entry).some(key => favoriteKeys.has(key)));
  const standouts = [...new Set([...picks, ...high])];
  const genres = new Map<string, { liked: LibraryEntry[]; dropped: LibraryEntry[] }>();
  for (const [key, subset] of [['liked', standouts], ['dropped', drops]] as const) {
    for (const entry of subset) {
      const tags = Array.isArray(entry.genres) ? entry.genres.filter((tag): tag is string => typeof tag === 'string' && !!tag.trim()) : [];
      for (const name of new Set(tags)) {
        const signal = genres.get(name) ?? { liked: [], dropped: [] };
        signal[key].push(entry);
        genres.set(name, signal);
      }
    }
  }
  const genreSignals = [...genres].map(([name, counts]) => ({ name, ...counts }));
  return {
    media, selected, rated, high, low, drops, picks, standouts,
    affinities: genreSignals.filter(row => row.liked.length >= 2).sort((a, b) => b.liked.length - a.liked.length || a.name.localeCompare(b.name)).slice(0, 3),
    dropPatterns: genreSignals.filter(row => row.dropped.length >= 2).sort((a, b) => b.dropped.length - a.dropped.length || a.name.localeCompare(b.name)).slice(0, 3),
  };
}
