import { entryId, finite, mangaEntry, remainingAnime, statusOf, visualNovel, type analyze, type LibraryEntry } from './analytics';
import type { Catalogue } from './franchises';

type Stats = ReturnType<typeof analyze>;
export const insightMedia = (entry: LibraryEntry) => visualNovel(entry) ? 'Visual novels' : mangaEntry(entry) ? 'Manga' : 'Anime';
export const insightScore = (entry: LibraryEntry) => {
  const value = finite(entry.score);
  return value <= 10 ? value : 0;
};

export function libraryHighlights(entries: LibraryEntry[], stats: Stats, catalogue: Catalogue) {
  const dates = Object.values(stats.years).flatMap(year => year.entries)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt) || entryId(a).localeCompare(entryId(b)));
  const months = new Map<string, number>();
  for (const entry of dates) {
    const month = entry.completedAt.slice(0, 7);
    months.set(month, (months.get(month) || 0) + 1);
  }
  const busiest = [...months].sort(([a, left], [b, right]) => right - left || b.localeCompare(a))[0];
  const milestones = [1, 10, 25, 50, 100, 250, 500, 1000]
    .filter(count => count <= dates.length).slice(-4).map(count => ({ count, entry: dates[count - 1] }));
  const nearFinish = entries.flatMap(entry => {
    if (!['watching', 'paused'].includes(statusOf(entry))) return [];
    const media = insightMedia(entry);
    const runtime = stats.times[entryId(entry)];
    const total = media === 'Visual novels' ? 100 : media === 'Manga'
      ? Math.floor(finite(entry.totalEpisodes || entry.chapterCount || entry.attributes?.chapterCount)) : runtime?.total;
    const progress = Math.floor(finite(entry.watchedEpisodes));
    if (!total || progress >= total || progress / total < 0.6) return [];
    const left = media === 'Anime' ? remainingAnime([entry], catalogue) : null;
    return [{ entry, media, progress, total, fraction: progress / total, minutes: left && !left.unknown ? left.minutes : null }];
  }).sort((a, b) => b.fraction - a.fraction || entryId(a.entry).localeCompare(entryId(b.entry))).slice(0, 8);
  const skipped = entries.reduce((count, entry) => count + (stats.times[entryId(entry)]?.skippedFillerEpisodes || 0), 0);
  return { busiest, milestones, nearFinish, dated: dates.length, skipped };
}

export function ratingBreakdown(entries: LibraryEntry[]) {
  const groups = new Map<string, { scores: number[]; completed: number; unratedCompleted: number }>();
  for (const entry of entries) {
    const media = insightMedia(entry);
    const group = groups.get(media) || { scores: [], completed: 0, unratedCompleted: 0 };
    const score = insightScore(entry);
    if (score) group.scores.push(score);
    if (statusOf(entry) === 'completed') {
      group.completed++;
      if (!score) group.unratedCompleted++;
    }
    groups.set(media, group);
  }
  return [...groups].map(([media, group]) => ({
    media, rated: group.scores.length, completed: group.completed, unratedCompleted: group.unratedCompleted,
    mean: group.scores.length ? group.scores.reduce((sum, score) => sum + score, 0) / group.scores.length : null,
  }));
}
