import { collection, doc, limit, onSnapshot, orderBy, query, where, type Firestore } from 'firebase/firestore';

export function followedIds(friends: unknown[]) {
  return [...new Set(friends.map(friend => typeof friend === 'string' ? friend : (friend as { uid?: unknown } | null)?.uid)
    .filter((id): id is string => typeof id === 'string' && id.length > 0 && !id.includes('/')))];
}

export function followingPeople(profile: { followingIds?: unknown[]; friends?: unknown[] } | undefined) {
  const friends = profile?.friends || [];
  const names = new Map(friends.flatMap(friend => {
    const person = friend as { uid?: unknown; username?: unknown } | null;
    return typeof person?.uid === 'string' && typeof person.username === 'string' ? [[person.uid, person.username] as const] : [];
  }));
  return followedIds(profile?.followingIds || friends).map(uid => ({ uid, username: names.get(uid) || 'AniLog member' }));
}

export const FOLLOWER_ACTIVITY_AUDIENCE = 'followers';

export function recentActivityId(id: string) {
  // Shared activity queries use the default document ID order.
  return `${String(9_999_999_999_999 - Date.now()).padStart(13, '0')}-${id}`;
}

const PROGRESS_SESSION_GAP_MS = 24 * 60 * 60 * 1000;

function compareActivity(a, b) {
  return (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0) ||
    (b.timestamp?.nanoseconds || 0) - (a.timestamp?.nanoseconds || 0) ||
    b.id.localeCompare(a.id);
}

export function chapterProgress(context: string) {
  const chapter = /^read (?:chapter ([1-9]\d*)|chapters ([1-9]\d*)[–-]([1-9]\d*)) of$/.exec(context);
  if (chapter) {
    const start = Number(chapter[1] || chapter[2]), value = Number(chapter[3] || chapter[1]);
    if (Number.isSafeInteger(value) && start <= value) return { kind: 'chapter', value, start };
  }
  return null;
}

function progressUpdate(item) {
  if (item.type !== 'progress' || item.noteContent || item.spoiler) return null;
  const episode = Number(/^watched (?:episode|ep) ([1-9]\d*)(?: of)?$/.exec(item.context)?.[1]);
  if (Number.isSafeInteger(episode)) return { kind: 'episode', value: episode, start: episode };
  const chapter = chapterProgress(item.context);
  if (chapter) return chapter;
  const percent = Number(/^read (\d{1,3}(?:\.\d+)?)% of$/.exec(item.context)?.[1]);
  return percent > 0 && percent <= 100 ? { kind: 'reading', value: percent, start: percent } : null;
}

export function groupProgressActivity(items: any[]) {
  const sessions = new Map<string, { value: number; start: number; time: number; index: number }>();
  const grouped: any[] = [];
  // Work oldest first so the first update's thread stays attached as a session grows.
  for (const item of [...items].sort(compareActivity).reverse()) {
    const update = progressUpdate(item);
    const time = item.timestamp?.seconds * 1000 + (item.timestamp?.nanoseconds || 0) / 1e6;
    if (!item.userId || !item.animeKitsuId || !update || !Number.isFinite(time)) {
      grouped.push(item);
      continue;
    }
    const { kind, value, start } = update;
    const key = JSON.stringify([item.userId, String(item.animeKitsuId), kind, item.sharedBy ?? null, item.audience ?? null]);
    const previous = sessions.get(key);
    const continues = previous && (kind === 'reading' ? value > previous.value : start === previous.value + 1);
    if (continues && time - previous.time <= PROGRESS_SESSION_GAP_MS) {
      const first = grouped[previous.index];
      const progressUpdates = [...(first.progressUpdates || [{ id: first.id, value: previous.value, ...(kind === 'chapter' ? { start: previous.start } : {}) }]),
        { id: item.id, value, ...(kind === 'chapter' ? { start } : {}) }];
      grouped[previous.index] = {
        ...item,
        id: first.id,
        context: kind === 'reading' ? `read up to ${value}% of` :
          kind === 'chapter' ? `read chapters ${previous.start}–${value} of` : `watched episodes ${previous.start}–${value} of`,
        progressKind: kind,
        progressUpdates,
      };
      sessions.set(key, { ...previous, value, time });
    } else {
      sessions.set(key, { value, start, time, index: grouped.length });
      grouped.push(item);
    }
  }
  return grouped.sort(compareActivity);
}

export function subscribeCommunityActivity(db: Firestore, appId: string, viewerId: string, authorIds: string[], count: number, onItems: (items: any[]) => void, onError: (error: Error) => void) {
  const ref = collection(db, `artifacts/${appId}/public/data/activity`);
  if (!viewerId || !authorIds.length) { onItems([]); return () => {}; }
  const results = new Map<string, any[]>();
  const publish = () => {
    const unique = new Map([...results.values()].flat().map(item => [item.id, item]));
    onItems(groupProgressActivity([...unique.values()]).slice(0, count));
  };
  const stops = [...new Set(authorIds)].map(authorId => {
    const own = authorId === viewerId;
    let scope: 'own' | 'followers' | 'mutual' | undefined;
    let stopActivity: (() => void) | undefined;
    let generation = 0;

    function listen(nextScope: NonNullable<typeof scope>) {
      if (scope === nextScope) return;
      const currentGeneration = ++generation;
      stopActivity?.();
      scope = nextScope;
      // Discard legacy mutual-only items before switching to the follower query.
      if (results.delete(authorId)) publish();
      stopActivity = onSnapshot(
        own ? query(ref, where('userId', '==', viewerId), orderBy('timestamp', 'desc'), limit(Math.max(count, 100)))
          : query(ref, where('userId', '==', authorId), where('sharedBy', '==', authorId),
            ...(nextScope === 'followers' ? [where('audience', '==', FOLLOWER_ACTIVITY_AUDIENCE)] : []),
            limit(Math.max(count, 25))),
        { includeMetadataChanges: true },
        snapshot => {
          if (generation !== currentGeneration) return;
          // Require server authorization before showing another account's activity.
          if (!own && snapshot.metadata.fromCache) {
            if (results.delete(authorId)) publish();
            return;
          }
          results.set(authorId, snapshot.docs.map(entry => ({ ...entry.data(), id: entry.id })));
          publish();
        }, error => {
          if (generation !== currentGeneration) return;
          results.delete(authorId);
          publish();
          if (nextScope === 'mutual' && error.code === 'permission-denied') listen('followers');
          else if (own || error.code !== 'permission-denied') onError(error);
        },
      );
    }

    if (own) {
      listen('own');
      return () => { generation++; stopActivity?.(); };
    }
    // Each author needs one activity query. The mutual query already includes follower updates.
    const stopProfile = onSnapshot(doc(db, `artifacts/${appId}/public/data/users/${authorId}`), { includeMetadataChanges: true }, profile => {
      if (profile.metadata.fromCache) return;
      const data = profile.data();
      const followsBack = followedIds(data?.followingIds || data?.friends || []).includes(viewerId);
      listen(followsBack ? 'mutual' : 'followers');
    }, error => {
      listen('followers');
      onError(error);
    });
    return () => { generation++; stopProfile(); stopActivity?.(); };
  });
  return () => stops.forEach(stop => stop());
}
