import { collection, deleteField, doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import { FOLLOWER_ACTIVITY_AUDIENCE, recentActivityId } from './community-activity';
import { profileMediaType } from './profile';
import { nextProgress, progressActivityContext } from './tracking';

export function progressActivityData(userId: string, username: string, title: string, mediaId: string, imageUrl: string, mediaType: ReturnType<typeof profileMediaType>, progress: number, previous?: number, completed = false) {
  const animeCompleted = completed && mediaType === 'anime';
  return {
    userId,
    username: username || 'AniLog member',
    type: animeCompleted ? 'status_change' : 'progress',
    animeTitle: title || 'Title',
    animeKitsuId: String(mediaId),
    animeImageUrl: typeof imageUrl === 'string' ? imageUrl : '',
    context: animeCompleted ? 'completed' : progressActivityContext(mediaType, progress, previous),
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
    const mediaType = profileMediaType({ ...current, kitsuId: mediaId });
    const next = nextProgress({ ...current, mediaType });
    if (!next) return null;
    const previousUpdate = Number(current.updatedAt?.toMillis?.() ?? current.updatedAt);
    const updatedAt = Number.isSafeInteger(previousUpdate)
      ? Math.max(next.changes.updatedAt, previousUpdate + 1) : next.changes.updatedAt;

    const title = typeof current.title === 'string' && current.title ? current.title : 'Title';
    transaction.update(entryRef, { ...next.changes, updatedAt, quickProgressActivityId: activityRef.id });
    transaction.set(activityRef, progressActivityData(userId, username, title, mediaId, current.imageUrl, mediaType, next.progress, undefined, next.completed));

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
    return { ...next, title, mediaType, activityId: activityRef.id, undo };
  });
}
