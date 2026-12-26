export function trackingDay(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function progressLimit(entry: any) {
  if (entry.mediaType === 'vn' || entry.showType === 'Visual Novel' || /^v[1-9]\d*$/.test(entry.kitsuId || entry.id)) return 100;
  const total = Number(entry.totalEpisodes || entry.chapterCount || entry.episodeCount || entry.attributes?.chapterCount || entry.attributes?.episodeCount);
  return Number.isSafeInteger(total) && total > 0 ? total : 0;
}

export function nextProgress(entry: any, now = Date.now()) {
  const isVn = entry.mediaType === 'vn' || entry.showType === 'Visual Novel';
  const watched = Number(entry.watchedEpisodes);
  const current = Number.isFinite(watched) ? Math.max(0, watched) : 0;
  const limit = progressLimit(entry);
  if (limit && current >= limit) return null;
  const progress = limit ? Math.min(limit, current + (isVn ? 5 : 1)) : current + 1;
  const completed = limit > 0 && progress >= limit;
  return {
    isVn, progress, completed,
    changes: {
      watchedEpisodes: progress,
      updatedAt: now,
      ...(!current && !entry.startedAt && !entry.completedAt && !entry.repeatCount
        ? { startedAt: trackingDay(new Date(now)) } : {}),
      ...(completed ? { status: 'completed', completedAt: entry.completedAt || trackingDay(new Date(now)) } : {}),
    },
  };
}

export function progressActivityContext(type: 'anime' | 'vn' | 'manga', progress: number, previous = progress - 1) {
  if (type === 'vn') return `read ${progress}% of`;
  if (type === 'manga') return previous < progress - 1 ? `read chapters ${previous + 1}–${progress} of` : `read chapter ${progress} of`;
  return `watched episode ${progress} of`;
}

export function scoreSummary(entries: any[]) {
  const counts = Array(10).fill(0);
  const scores = entries.map(entry => Number(entry.score)).filter(score => Number.isFinite(score) && score > 0 && score <= 10).sort((a, b) => a - b);
  // Nearest whole-score bucket; positive scores below 1 belong in bucket 1.
  scores.forEach(score => counts[Math.max(1, Math.round(score)) - 1]++);
  const mid = Math.floor(scores.length / 2);
  return {
    counts,
    ratedCount: scores.length,
    meanScore: scores.length ? (scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1) : '0.0',
    medianScore: scores.length ? (scores.length % 2 ? scores[mid] : (scores[mid - 1] + scores[mid]) / 2).toFixed(1) : '0.0',
    maxCount: Math.max(...counts, 1),
  };
}

export function planImport(entries: any[], existing: any[], overwrite: boolean, normalize: (title: string) => string) {
  const ids = new Map(existing.map(entry => [String(entry.id || entry.kitsuId),entry]));
  const aliases = new Set(existing.filter(e=>e.anilistId && !String(e.id || e.kitsuId).startsWith('manga:') && e.mediaType!=='manga')
    .map(e=>'anilist:'+e.anilistId));
  const titleKey = (entry: any) => {
    const title = normalize(entry.title || '');
    if (!title) return '';
    const id = String(entry.kitsuId || entry.id || '');
    const type = entry.mediaType || (id.startsWith('manga:') ? 'manga' : /^v\d+$/.test(id) ? 'vn' : 'anime');
    return `${type}:${title}`;
  };
  const titles = new Set(existing.map(titleKey).filter(Boolean));
  const seen = new Set<string>();
  return entries.map(entry => {
    const id = String(entry.kitsuId);
    const title = titleKey(entry);
    const exact = ids.has(id);
    const duplicate = seen.has(id);
    seen.add(id);
    const previous=ids.get(id);
    const changes=importChanges(entry,previous);
    const start=entry.startedAt || previous?.startedAt, end=entry.completedAt || previous?.completedAt;
    const reason = duplicate ? 'Duplicate source entry' : start && end && start>end ? 'Check dates' : exact ? (!overwrite ? 'Keep AniLog' : changes.length ? 'Update exact ID' : 'Unchanged')
      : aliases.has(id) ? 'Already linked' : title && titles.has(title) ? 'Skip title-only match' : 'Add';
    return {entry,reason,changes,importable:reason==='Add' || reason==='Update exact ID'};
  });
}

export function importPayload(entry: any, existing?: any) {
  const payload = { ...entry };
  if (existing) {
    // Overwrite imported tracking fields, never local journal notes or settings.
    delete payload.notes;
    if (existing.imageUrl) delete payload.imageUrl;
    for (const field of ['startedAt', 'completedAt']) {
      if (existing[field] && !payload[field]) delete payload[field];
    }
    if (typeof existing.updatedAt === 'number' && typeof payload.updatedAt === 'number') {
      payload.updatedAt = Math.max(existing.updatedAt + 1, payload.updatedAt);
    }
  }
  return payload;
}

// Audit user-facing changes, ignoring sync timestamps and preserving local-only fields.
export function importChanges(entry:any,previous?:any) {
  return Object.entries(importPayload(entry,previous))
    .filter(([key,value])=>key!=='updatedAt' && JSON.stringify(previous?.[key])!==JSON.stringify(value))
    .map(([key,value])=>({key,before:previous?.[key],after:value}));
}

export function resetBackup(username: string, animeList: any[], activity: any[], exportedAt = new Date().toISOString()) {
  return { exportedAt, username, animeList, activity };
}
