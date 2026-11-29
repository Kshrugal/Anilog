import { collection, doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';

export async function saveActivityInteraction(
  db: Firestore,
  appId: string,
  activityId: string,
  userId: string,
  username: string,
  type: 'like' | 'comment',
  text = '',
) {
  const root = `artifacts/${appId}/public/data`;
  const activity = doc(db, `${root}/activity/${activityId}`);
  const interactions = collection(activity, 'interactions');
  const reaction = type === 'like' ? doc(interactions, `like_${userId}`) : doc(interactions);
  return runTransaction(db, async transaction => {
    const activitySnapshot = await transaction.get(activity);
    if (!activitySnapshot.exists()) throw new Error('This activity is unavailable.');
    const ownerId = activitySnapshot.data().userId;
    const notice = ownerId !== userId ? doc(db, `${root}/followInboxes/${ownerId}/items/react_${activityId}_${reaction.id}`) : null;
    if (type === 'like' && (await transaction.get(reaction)).exists()) {
      transaction.delete(reaction);
      if (notice) transaction.delete(notice);
      return;
    }

    const actor = notice ? (await transaction.get(doc(db, `${root}/users/${userId}`))).data() : undefined;
    const displayName = actor?.username || username;
    const timestamp = serverTimestamp();
    transaction.set(reaction, { type, userId, username: displayName, timestamp, ...(type === 'comment' ? { text } : {}) });
    if (notice) transaction.set(notice, {
      userId, username: displayName, direction: 'incoming', timestamp, kind: type, activityId, interactionId: reaction.id,
    });
  });
}
