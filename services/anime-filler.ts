type EpisodeRange = [first: number, last: number];
const maxEpisode = 25_000;
export const maxFillerInputLength = 4_000;

export function parseFillerEpisodes(value: unknown, total = 0): EpisodeRange[] | null {
  if (typeof value !== 'string' || value.length > maxFillerInputLength) return null;
  if (!value.trim()) return [];
  const ranges: EpisodeRange[] = [];
  const limit = total > 0 ? Math.min(total, maxEpisode) : maxEpisode;
  for (const part of value.split(',')) {
    const match = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/.exec(part.trim());
    if (!match) return null;
    const first = Number(match[1]);
    const last = Number(match[2] || match[1]);
    if (first < 1 || last < first || last > limit) return null;
    ranges.push([first, last]);
  }
  ranges.sort(([left], [right]) => left - right);
  const merged: EpisodeRange[] = [];
  for (const [first, last] of ranges) {
    const previous = merged.at(-1);
    if (previous && first <= previous[1] + 1) previous[1] = Math.max(previous[1], last);
    else merged.push([first, last]);
  }
  return formatFillerEpisodes(merged).length <= maxFillerInputLength ? merged : null;
}

export function formatFillerEpisodes(ranges: EpisodeRange[]) {
  return ranges.map(([first, last]) => first === last ? String(first) : `${first}–${last}`).join(', ');
}

export function countFillerEpisodes(ranges: EpisodeRange[], through: number, after = 0) {
  return ranges.reduce((count, [first, last]) => count + Math.max(0, Math.min(last, through) - Math.max(first, after + 1) + 1), 0);
}

type FillerGuide = {
  aniListId: number;
  total: number;
  duration: number;
  sourceUrl: string;
  episodes: string;
  count: number;
  reviewedThrough?: number;
};
const guides = new Map<string, FillerGuide>();

function addGuide(aniListId: number, malId: number, kitsuId: number, total: number, duration: number, slug: string, episodes: string, reviewedThrough?: number) {
  const ranges = parseFillerEpisodes(episodes, total || reviewedThrough);
  if (!ranges) throw new Error(`Invalid filler guide for ${slug}`);
  const guide = {
    aniListId, total, duration, sourceUrl: `https://www.animefillerlist.com/shows/${slug}`,
    episodes: formatFillerEpisodes(ranges), count: countFillerEpisodes(ranges, total || reviewedThrough || maxEpisode), reviewedThrough,
  };
  guides.set(`anilist:${aniListId}`, guide);
  guides.set(`mal:${malId}`, guide);
  guides.set(`kitsu:${kitsuId}`, guide);
}

// Pure filler only. Mixed and anime-canon episodes stay in the guide's counted time.
addGuide(20, 20, 11, 220, 23, 'naruto', '26,97,101-106,136-140,143-219');
addGuide(1735, 1735, 1555, 500, 23, 'naruto-shippuden', '57-71,91-112,144-151,170-171,176-196,223-242,257-260,271,279-281,284-295,303-320,347-361,376-377,388-390,394-413,416-417,422-423,427-450,464-468,480-483');
addGuide(97938, 34566, 13051, 293, 24, 'boruto-naruto-next-generations', '16-17,40-41,48-50,67-69,96-97,112-119,138-140,152-154,156,256');
addGuide(269, 269, 244, 366, 24, 'bleach', '33,50,64-108,128-137,147-149,168-189,204-205,213-214,228-266,287,298-299,303-305,311-341,355');
addGuide(223, 223, 199, 153, 25, 'dragon-ball', '30-33,45,79-83,127-132,149-153');
addGuide(813, 813, 720, 291, 24, 'dragon-ball-z', '9-10,12-16,39-43,100,102,108-117,124-125,170-171,174,195-199,202-203,274,288');
addGuide(21175, 30694, 10879, 131, 24, 'dragon-ball-super', '4,15,42-46,68-70,73-76');
addGuide(21, 21, 12, 0, 24, 'one-piece', '54-60,98-99,102,131-143,196-206,220-225,279-283,291-292,303,317-319,326-336,382-384,406-407,426-429,457-458,492,542,575-578,590,626-627,747-750,780-782,895-896,907,1029-1030', 1168);
addGuide(97940, 34572, 13209, 170, 24, 'black-clover', '29,66,68,82,123-125,131,134-135,142-149');
addGuide(6702, 6702, 4676, 175, 24, 'fairy-tail', '9,19,50,70-75,125-150');
// The Fairy Tail guide numbers these episodes as 202–226 and 268 across both listings.
addGuide(20626, 22043, 8203, 102, 24, 'fairy-tail', '27-51,93');
addGuide(249, 249, 224, 167, 24, 'inuyasha', '59,63-65,68,72,75-79,89-101,129-130,133-134,136-140,162-163');
addGuide(5114, 5114, 3936, 64, 25, 'fullmetal-alchemist-brotherhood', '27');

export function animeFillerGuide(key: string, listedTotal = 0) {
  const guide = guides.get(key);
  return guide && (!listedTotal || !guide.total || guide.total === listedTotal) ? guide : undefined;
}
