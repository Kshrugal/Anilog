import { collection, deleteField, doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import { FOLLOWER_ACTIVITY_AUDIENCE, recentActivityId } from './community-activity';
import { profileIsVn } from './profile';
import { nextProgress } from './tracking';

export function progressActivityData(userId: string, username: string, title: string, mediaId: string, imageUrl: string, isVn: boolean, progress: number) {
  return {
    userId,
    username: username || 'AniLog member',
    type: 'progress',
    animeTitle: title || 'Title',
    animeKitsuId: String(mediaId),
    animeImageUrl: typeof imageUrl === 'string' ? imageUrl : '',
    context: isVn ? `read ${progress}% of` : `watched episode ${progress} of`,
    sharedBy: userId,
    audience: FOLLOWER_ACTIVITY_AUDIENCE,
    timestamp: serverTimestamp(),
  };
}

export async function saveQuickProgress(db: Firestore, appId: string, userId: string, username: string, entryId: string, fallbackMediaId: string) {
  const root = `artifacts/${appId}/public/data`;
  const entryRef = doc(db, `${root}/users/${userId}/animeList`, entryId);
  const activity = collection(db, `${root}/activity`);
  // Keep the same activity ID if Firestore retries the transaction.
  const activityRef = doc(activity, recentActivityId(doc(activity).id));
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(entryRef);
    if (!snapshot.exists()) return null;
    const current = snapshot.data();
    if (current.status && !['watching', 'reading'].includes(current.status)) return null;

    const mediaId = current.kitsuId || fallbackMediaId || entryId;
    const isVn = profileIsVn({ ...current, kitsuId: mediaId });
    const next = nextProgress({ ...current, mediaType: isVn ? 'vn' : 'anime' });
    if (!next) return null;
    const previousUpdate = Number(current.updatedAt?.toMillis?.() ?? current.updatedAt);
    const updatedAt = Number.isSafeInteger(previousUpdate)
      ? Math.max(next.changes.updatedAt, previousUpdate + 1) : next.changes.updatedAt;

    const title = typeof current.title === 'string' && current.title ? current.title : 'Title';
    transaction.update(entryRef, { ...next.changes, updatedAt, quickProgressActivityId: activityRef.id });
    transaction.set(activityRef, progressActivityData(userId, username, title, mediaId, current.imageUrl, isVn, next.progress));

    const changedFields = Object.keys(next.changes).filter(field => field !== 'updatedAt');
    // Restore the original values, including fields absent on legacy entries.
    const undo = () => runTransaction(db, async undoTransaction => {
      const latest = (await undoTransaction.get(entryRef)).data();
      if (latest?.quickProgressActivityId !== activityRef.id || latest.updatedAt !== updatedAt ||
          changedFields.some(field => !Object.is(latest[field], next.changes[field]))) return false;

      undoTransaction.update(entryRef, {
        ...Object.fromEntries(changedFields.map(field => [field, current[field] === undefined ? deleteField() : current[field]])),
        quickProgressActivityId: deleteField(),
        updatedAt: Math.max(Date.now(), updatedAt + 1),
      });
      undoTransaction.delete(activityRef);
      return true;
    });
    return { ...next, title, activityId: activityRef.id, undo };
  });
}
