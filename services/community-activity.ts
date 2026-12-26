import { gameTime, isGameId } from './profile';
import { collection, doc, getDocsFromServer, limit, onSnapshot, orderBy, query, startAfter, where, type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore';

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

function progressUpdate(item) {
  if (item.type !== 'progress' || item.noteContent || item.spoiler) return null;
  if (String(item.animeKitsuId).startsWith('game:') && isGameId(String(item.animeKitsuId))) {
    const match = /^played (?:(\d+)h(?: (\d+)m)?|(\d+)m) of$/.exec(item.context);
    const minutes = match ? Number(match[1] || 0) * 60 + Number(match[2] || match[3] || 0) : 0;
    return Number.isSafeInteger(minutes) && minutes > 0 && minutes <= 6_000_000 ? { kind: 'game', value: minutes, start: minutes } : null;
  }
  const episode = Number(/^watched (?:episode|ep) ([1-9]\d*)(?: of)?$/.exec(item.context)?.[1]);
  if (Number.isSafeInteger(episode)) return { kind: 'episode', value: episode, start: episode };
  const chapter = /^read (?:chapter ([1-9]\d*)|chapters ([1-9]\d*)[–-]([1-9]\d*)) of$/.exec(item.context);
  if (chapter) {
    const start = Number(chapter[1] || chapter[2]), value = Number(chapter[3] || chapter[1]);
    if (Number.isSafeInteger(value) && start <= value) return { kind: 'chapter', value, start };
  }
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
    const continues = previous && (kind === 'game' || (kind === 'reading' ? value > previous.value : start === previous.value + 1));
    if (continues && time - previous.time <= PROGRESS_SESSION_GAP_MS) {
      const first = grouped[previous.index];
      const sessionValue = kind === 'game' ? previous.value + value : value;
      const progressUpdates = [...(first.progressUpdates || [{ id: first.id, value: previous.value, ...(kind === 'chapter' ? { start: previous.start } : {}) }]),
        { id: item.id, value, ...(kind === 'chapter' ? { start } : {}) }];
      grouped[previous.index] = {
        ...item,
        id: first.id,
        context: kind === 'game' ? `played ${gameTime(sessionValue)} of` : kind === 'reading' ? `read up to ${value}% of` :
          kind === 'chapter' ? `read chapters ${previous.start}–${value} of` : `watched episodes ${previous.start}–${value} of`,
        progressKind: kind,
        progressUpdates,
      };
      sessions.set(key, { ...previous, value: sessionValue, time });
    } else {
      sessions.set(key, { value, start, time, index: grouped.length });
      grouped.push(item);
    }
  }
  // A single save can emit separate progress, completion and rating posts.
  // Preserve each original discussion and never cross an audience boundary.
  const bundles = new Map<string, { start:number; rows:any[] }>();
  const result: {single?:any; rows?:{action:string;item:any}[]}[] = [];
  for (const item of grouped.sort(compareActivity)) {
    const finish = ['status_change','add'].includes(item.type) && /^(?:moved to |added to )?completed$/.test(item.context);
    const score = item.type==='rate' && /^rated (?:10|[0-9](?:\.\d+)?)\/10$/.test(item.context);
    const time = item.timestamp?.seconds;
    if (!item.userId || !item.animeKitsuId || item.noteContent || item.spoiler || !Number.isFinite(time)
        || (!finish && !score && !progressUpdate(item) && !item.progressUpdates)) {
      result.push({single:item});
      continue;
    }
    const key = JSON.stringify([item.userId,item.animeKitsuId,item.sharedBy ?? null,item.audience ?? null]);
    const previous = bundles.get(key);
    const action = finish?'finish':score?'score':'progress';
    if (!previous || previous.start-time>600 || previous.rows.some(row=>row.action===action)) {
      const bundle = {start:time,rows:[{action,item}]};
      bundles.set(key,bundle);
      result.push(bundle);
    } else previous.rows.push({action,item});
  }
  return result.map(bundle=>{
    if (bundle.single) return bundle.single;
    const rows = bundle.rows;
    if (rows.length===1) return rows[0].item;
    const find = action=>rows.find(row=>row.action===action)?.item;
    const progress = find('progress'), finish = find('finish'), score = find('score');
    const main = progress || finish;
    const context = finish ? 'completed' : progress.context;
    return {...main, timestamp:rows[0].item.timestamp,
      context:score ? context+' · '+score.context : context,
      sessionRating:!!score, sessionThreads:rows.map(row=>row.item).filter(item=>item!==main)};
  });
}

type HistoryState = 'idle' | 'loading' | 'end' | 'error';
export function subscribeCommunityActivity(db: Firestore, appId: string, viewerId: string, authorIds: string[], count: number, onItems: (items: any[]) => void, onError: (error: Error) => void, onHistory?: (state: HistoryState) => void) {
  const ref = collection(db, `artifacts/${appId}/public/data/activity`);
  if (!viewerId || !authorIds.length) { onItems([]); return Object.assign(() => {}, { loadMore: async () => {} }); }
  const results = new Map<string, any[]>();
  const history = new Map<string, Map<string, any>>();
  const pages = new Map<string, { load: () => Promise<void>; boundary: () => any }>();
  const preview = !onHistory && count === 4;
  let visibleCount = count;
  let groupedItems: any[] = [];
  let stopped = false;
  let loading = false;
  const failedPages = new Set<string>();
  const reportHistory = () => {
    if (!stopped) onHistory?.(loading ? 'loading' : failedPages.size ? 'error' : pages.size || groupedItems.length > visibleCount ? 'idle' : 'end');
  };
  // Backfill only streams that can fill a gap or extend a visible session.
  // Each preview stays within the previous per-author query ceiling.
  async function fillPreview() {
    if (stopped || loading || !pages.size) return;
    loading = true;
    try {
      while (!stopped && pages.size) {
        const visible = groupedItems.slice(0, visibleCount);
        const readers = [...pages.entries()].filter(([author, page]) => {
          if (visible.length < visibleCount) return true;
          const boundary = page.boundary();
          return visible.some(item => {
            if (item.userId !== author) return false;
            const gap = item.timestamp?.seconds - boundary.timestamp?.seconds;
            if (item.progressUpdates || progressUpdate(item)) {
              // A chain may extend more than a day from its most recent update.
              const first = history.get(author)?.get(item.id) || results.get(author)?.find(row => row.id === item.id);
              return (first || item).timestamp?.seconds - boundary.timestamp?.seconds <= PROGRESS_SESSION_GAP_MS / 1000;
            }
            return gap <= 600 && (item.type === 'rate' || /^(?:moved to |added to )?completed$/.test(item.context));
          });
        }).slice(0, 4);
        if (!readers.length) break;
        await Promise.all(readers.map(([, page]) => page.load()));
        if (!stopped) publish();
        if (failedPages.size) break;
      }
    } finally { loading = false; }
  }
  const publish = () => {
    const unique = new Map([...history.values()].flatMap(items => [...items.entries()]));
    for (const items of results.values()) for (const item of items) unique.set(item.id, item);
    groupedItems = groupProgressActivity([...unique.values()]);
    onItems(groupedItems.slice(0, visibleCount));
    if (preview && !loading && pages.size) void Promise.resolve().then(fillPreview);
  };
  const stops = [...new Set(authorIds)].map(authorId => {
    const own = authorId === viewerId;
    let scope: 'own' | 'followers' | 'mutual' | undefined;
    let stopActivity: (() => void) | undefined;
    let generation = 0;
    let cursor: QueryDocumentSnapshot | undefined;
    let live: QueryDocumentSnapshot[] = [];
    let exhausted = false;
    let historyEpoch = 0;
    const toItem = (entry: QueryDocumentSnapshot) => ({ ...entry.data(), id: entry.id });
    function clearAuthor() {
      historyEpoch++;
      failedPages.delete(authorId);
      pages.delete(authorId);
      const hadHistory = history.delete(authorId);
      cursor = undefined;
      live = [];
      exhausted = false;
      if (results.delete(authorId) || hadHistory) publish();
      reportHistory();
    }

    function listen(nextScope: NonNullable<typeof scope>) {
      if (scope === nextScope) return;
      const currentGeneration = ++generation;
      stopActivity?.();
      scope = nextScope;
      // Discard legacy mutual-only items before switching to the follower query.
      clearAuthor();
      const constraints = own ? [where('userId', '==', viewerId), orderBy('timestamp', 'desc')]
        : [where('userId', '==', authorId), where('sharedBy', '==', authorId),
          ...(nextScope === 'followers' ? [where('audience', '==', FOLLOWER_ACTIVITY_AUDIENCE)] : [])];
      // Social needs stable thread IDs for replies and likes across long sessions.
      const liveLimit = preview ? 6 : Math.max(count, own ? 100 : 25);
      const budget = own ? 100 : 25;
      async function loadPage() {
        if (stopped || generation !== currentGeneration) return;
        const after = cursor || live.at(-1);
        if (!after) return;
        const epoch = historyEpoch;
        try {
          const size = preview ? Math.min(12, budget - liveLimit - (history.get(authorId)?.size || 0)) : 25;
          if (size <= 0) { exhausted = true; pages.delete(authorId); return; }
          const page = await getDocsFromServer(query(ref, ...constraints, startAfter(after), limit(size)));
          if (generation !== currentGeneration || epoch !== historyEpoch || stopped) return;
          failedPages.delete(authorId);
          const items = history.get(authorId) || new Map();
          const liveIds = new Set(live.map(entry => entry.id));
          for (const entry of page.docs) if (!liveIds.has(entry.id)) items.set(entry.id, toItem(entry));
          history.set(authorId, items);
          cursor = page.docs.at(-1) || after;
          exhausted = page.docs.length < size || (preview && items.size + liveLimit >= budget);
          if (exhausted) pages.delete(authorId);
        } catch (error) {
          if (generation !== currentGeneration || epoch !== historyEpoch || stopped) return;
          if (error.code === 'permission-denied') {
            clearAuthor();
            if (nextScope === 'mutual') listen('followers');
          } else failedPages.add(authorId);
        }
      }
      stopActivity = onSnapshot(
        query(ref, ...constraints, limit(liveLimit)),
        { includeMetadataChanges: true },
        snapshot => {
          if (generation !== currentGeneration) return;
          // Require server authorization before showing another account's activity.
          if (!own && snapshot.metadata.fromCache) {
            clearAuthor();
            return;
          }
          if (onHistory || preview) {
            const oldest = snapshot.docs.at(-1);
            const currentIds = new Set(snapshot.docs.map(entry => entry.id));
            // A reconnect can replace the entire live window. The former cursor
            // would jump straight over the gap. Resume from the new live edge.
            const disconnected = live.length > 0 && !live.some(doc => currentIds.has(doc.id));
            if (disconnected || snapshot.docs.length < liveLimit) {
              history.delete(authorId);
              cursor = undefined;
              exhausted = false;
              failedPages.delete(authorId);
              historyEpoch++;
              live = [];
            }
            const archived = history.get(authorId) || new Map();
            for (const id of currentIds) archived.delete(id);
            for (const entry of live) {
              if (currentIds.has(entry.id)) continue;
              if (snapshot.docs.length === liveLimit && oldest
                && (own ? compareActivity(toItem(entry), toItem(oldest)) > 0 : entry.id > oldest.id)) archived.set(entry.id, toItem(entry));
              else archived.delete(entry.id);
            }
            history.set(authorId, archived);
            live = snapshot.docs;
            if (preview && archived.size > budget - liveLimit) {
              const keep = [...archived.values()].sort(compareActivity).slice(0, budget - liveLimit);
              history.set(authorId, new Map(keep.map(item => [item.id, item])));
            }
            if (!exhausted && live.length === liveLimit) pages.set(authorId, { load: loadPage, boundary: () => toItem(cursor || live.at(-1)) });
            else pages.delete(authorId);
          }
          results.set(authorId, snapshot.docs.map(toItem));
          publish();
          reportHistory();
        }, error => {
          if (generation !== currentGeneration) return;
          clearAuthor();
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
  const stop = () => { stopped = true; stops.forEach(cancel => cancel()); };
  return Object.assign(stop, {
    async loadMore() {
      if (loading || stopped || (!pages.size && groupedItems.length <= visibleCount)) return;
      loading = true;
      const retrying = failedPages.size > 0;
      if (!retrying) visibleCount += 25;
      reportHistory();
      const threshold = groupedItems[visibleCount - 1];
      const readers = [...pages.entries()].filter(([author,page]) => retrying
        ? failedPages.has(author)
        : !threshold || compareActivity(page.boundary(), threshold) < 0);
      for (let offset = 0; offset < readers.length && !stopped; offset += 8) {
        await Promise.all(readers.slice(offset, offset + 8).map(([author,page]) => pages.get(author) === page ? page.load() : undefined));
      }
      loading = false;
      if (!stopped) { publish(); reportHistory(); }
    },
  });
}
