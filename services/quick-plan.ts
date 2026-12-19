import { collection, doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import { FOLLOWER_ACTIVITY_AUDIENCE, recentActivityId } from './community-activity';
import { gameLog, saveGameLog } from './game-library';
import { profileMediaId, profileMediaType } from './profile';

export async function planTitle(db: Firestore, appId: string, uid: string, username: string, item: any) {
  const id = profileMediaId(item);
  const mediaType = profileMediaType(item);
  const data = item.attributes || item;
  const title = item.title || data.canonicalTitle;
  if (!uid || !title || !id || id.includes('/')) throw new Error('Incomplete title');
  if (mediaType === 'game') {
    await saveGameLog(db, appId, uid, id, null, gameLog(title, 'planned', '0', 0, item.steamAppId ? 'Steam' : '', ''), {});
    return true;
  }
  const base = 'artifacts/' + appId + '/public/data';
  const target = doc(db, base + '/users/' + uid + '/animeList', id);
  const feed = collection(db, base + '/activity');
  const post = doc(feed, recentActivityId(doc(feed).id));
  const imageUrl = item.imageUrl || data.posterImage?.large || data.posterImage?.original || '';
  return runTransaction(db, async tx => {
    if ((await tx.get(target)).exists()) return false;
    tx.set(target, {
      kitsuId: id, title, mediaType, imageUrl, status:'planned', score:0, watchedEpisodes:0,
      totalEpisodes: Number(data.chapterCount || data.episodeCount || 0),
      durationMinutes: Number(data.episodeLength || 0), genres:data.genres || [],
      showType: data.showType || item.showType || mediaType, updatedAt: Date.now(),
      provider: item.provider || data.provider || (mediaType === 'vn' ? 'vndb' : 'anilist'),
      anilistId: data.anilistId || null, nextAiringEpisode:data.nextAiringEpisode || null,
    });
    tx.set(post, { userId:uid, username:username || 'AniLog member', type:'add', animeTitle:title,
      animeKitsuId:id, animeImageUrl:imageUrl, context:'added to planned',
      sharedBy:uid, audience:FOLLOWER_ACTIVITY_AUDIENCE, timestamp:serverTimestamp() });
    return true;
  });
}
