import { finite, mangaEntry, statusOf, visualNovel, type LibraryEntry } from './analytics';

export const insightMedia = (entry: LibraryEntry) => visualNovel(entry) ? 'Visual novels' : mangaEntry(entry) ? 'Manga' : 'Anime';
export const insightScore = (entry: LibraryEntry) => {
  const value = finite(entry.score);
  return value <= 10 ? value : 0;
};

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
