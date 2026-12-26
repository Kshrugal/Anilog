import ts from 'typescript';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc, writeBatch, deleteDoc, query, where, limit, serverTimestamp } from 'firebase/firestore';

const projectId = 'demo-anilog';
const env = await initializeTestEnvironment({ projectId,
  firestore: { port: 8080, ...emulatorAddress(process.env.FIRESTORE_EMULATOR_HOST), rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
  storage: { port: 9199, ...emulatorAddress(process.env.FIREBASE_STORAGE_EMULATOR_HOST), rules: await readFile(new URL('../storage.rules', import.meta.url), 'utf8') },
});
function emulatorAddress(address) {
  if (!address) return { host: '127.0.0.1' };
  const { hostname, port } = new URL(`http://${address}`);
  return { host: hostname, port: Number(port) };
}
const root = 'artifacts/demo-anilog/public/data';
const owner = env.authenticatedContext('owner'), stranger = env.authenticatedContext('stranger'), guest = env.unauthenticatedContext();
const image = { url: '', path: '', x: 50, y: 50, zoom: 1 };
const identity = { version: 1, revision: 1, bio: '**Hello** ||spoiler||', accent: 'cyan', bannerMode: 'collage', avatar: image, banner: image, modules: ['bio', 'progress', 'anime', 'vn', 'characters', 'activity'] };
const identityPath = `${root}/profileIdentity/owner`;
const userPath = `${root}/users/owner`;
let assertions = 0;
const allowed = async promise => { const value = await assertSucceeds(promise); assertions++; return value; };
const denied = async promise => { await assertFails(promise); assertions++; };
try {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, `${root}/users/legacy`), { uid: 'legacy', username: 'Legacy', top10: ['preserved'], bannerUrl: 'https://example.test/legacy.jpg', streak: 3, lastLogin: 1 });
    await deleteDoc(doc(db, identityPath));
    for (const item of (await getDocs(collection(db, `${identityPath}/showcases`))).docs) await deleteDoc(item.ref);
    await setDoc(doc(db, userPath), { uid: 'owner', username: 'Owner', libraryPublic: true });
    await setDoc(doc(db, `${userPath}/animeList/anilist:20`), { kitsuId: 'anilist:20', title: 'Naruto', status: 'completed', notes: 'PRIVATE JOURNAL SECRET', personalTags: ['private'] });
    await setDoc(doc(db, `artifacts/demo-anilog/privateUsers/owner/journal/entry`), { notes: 'secret' });
  });
  for (const context of [guest, stranger]) {
    await denied(getDoc(doc(context.firestore(), `${userPath}/animeList/anilist:20`)));
    await denied(getDocs(collection(context.firestore(), `${userPath}/animeList`)));
    await denied(getDoc(doc(context.firestore(), 'artifacts/demo-anilog/privateUsers/owner/journal/entry')));
    await denied(getDoc(doc(context.firestore(), 'artifacts/demo-anilog/privateUsers/owner/settings/appearance')));
    await denied(setDoc(doc(context.firestore(), identityPath), identity));
  }
  await allowed(getDoc(doc(owner.firestore(), `${userPath}/animeList/anilist:20`)));
  const gameJournal = 'artifacts/demo-anilog/privateUsers/owner/journal';
  const gameId = 'game:steam:1902690';
  const game = { mediaType: 'game', status: 'playing', title: 'Fate/Samurai Remnant', playtimeMinutes: 165 };
  await allowed(setDoc(doc(owner.firestore(), `${gameJournal}/${gameId}`), game));
  assert.equal((await allowed(getDocs(query(collection(owner.firestore(), gameJournal), where('mediaType', '==', 'game'))))).size, 1);
  for (const context of [guest, stranger]) {
    await denied(getDocs(query(collection(context.firestore(), gameJournal), where('mediaType', '==', 'game'))));
    await denied(getDoc(doc(context.firestore(), `${gameJournal}/${gameId}`)));
  }
  await denied(updateDoc(doc(stranger.firestore(), `${gameJournal}/${gameId}`), { playtimeMinutes: 0 }));
  await allowed(deleteDoc(doc(owner.firestore(), `${gameJournal}/${gameId}`)));
  const projectionPath = `${userPath}/sharedGames/${gameId}`;
  const privateMoments = [{ id:'mine',kind:'Quote',text:'Secret text',location:'Route 3',spoiler:true,favorite:true }];
  await allowed(updateDoc(doc(owner.firestore(), `${userPath}/animeList/anilist:20`), {moments:privateMoments}));
  await denied(getDoc(doc(stranger.firestore(), `${userPath}/animeList/anilist:20`)));
  const sharedGame = { ...game, updatedAt: 1, score: 8.5, completedAt: '2026-12-01' };
  await denied(setDoc(doc(stranger.firestore(), projectionPath), sharedGame));
  await denied(setDoc(doc(owner.firestore(), projectionPath), { ...sharedGame, moments:privateMoments }));
  await denied(setDoc(doc(owner.firestore(), projectionPath), { ...sharedGame, notes: 'PRIVATE' }));
  await denied(setDoc(doc(owner.firestore(), projectionPath), { ...sharedGame, completedAt: '2026-99-01' }));
  await allowed(setDoc(doc(owner.firestore(), projectionPath), sharedGame));
  assert.equal((await allowed(getDoc(doc(guest.firestore(), projectionPath)))).data().playtimeMinutes, 165);
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryPublic: false }));
  await denied(getDoc(doc(guest.firestore(), projectionPath)));
  await denied(getDocs(collection(stranger.firestore(), `${userPath}/sharedGames`)));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryPublic: true }));
  await allowed(deleteDoc(doc(owner.firestore(), projectionPath)));
  // Exercise the application transaction against the same emulator as the profile projection.
  const moduleUrl = code => 'data:text/javascript;base64,' + Buffer.from(ts.transpile(code, {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  })).toString('base64');
  const serviceSource = name => readFile(new URL('../services/' + name + '.ts', import.meta.url), 'utf8');
  const loadService = async name => import(moduleUrl((await serviceSource(name))
    .replace("'firebase/firestore'", JSON.stringify(import.meta.resolve('firebase/firestore')))
    .replace("'./tracking'", JSON.stringify(moduleUrl(await serviceSource('tracking'))))
    .replace("'./profile'", JSON.stringify(moduleUrl(await serviceSource('profile'))))
    .replace('import.meta.env.VITE_DEPLOY_ENV', "'preview'")));
  const { updateSelection } = await loadService('bulk-library');
  const { readOptions, saveOptions } = await loadService('account-options');
  const db = owner.firestore();
  const args = [db, 'demo-anilog', 'owner'];
  assert.equal((await readOptions(...args)).postGames, false);
  await allowed(saveOptions(...args, { postGames: true }));
  await allowed(saveOptions(...args, { seen: 5 }));
  assert.deepEqual(await readOptions(...args), { postGames: true, seen: 5 });
  await denied(readOptions(stranger.firestore(), 'demo-anilog', 'owner'));
  const {restoreMissing}=await loadService('restore-library');
  const recovery=Array.from({length:26},(_,n)=>({
    id:n===25?'game:steam:125':'anilist:'+(10000+n),game:n===25,
    data:{mediaType:n===25?'game':'anime',title:'Saved '+n,status:'planned',hiddenFromStats:true}
  }));
  let interrupted=false;
  await assert.rejects(restoreMissing(...args,recovery,()=>{if(interrupted) throw new Error('Interrupted');},()=>{interrupted=true;}),/Interrupted/);
  const first=doc(db,userPath+'/animeList/anilist:10000');
  await allowed(updateDoc(first,{title:'More recent edit'}));
  assert.equal(await restoreMissing(...args,recovery,()=>{},()=>{}),1);
  assert.equal((await getDoc(first)).data().title,'More recent edit');
  assert.equal((await getDoc(doc(db,gameJournal,'game:steam:125'))).data().hiddenFromStats,true);
  assert.equal((await getDoc(doc(db,userPath+'/sharedGames/game:steam:125'))).exists(),false);
  await denied(restoreMissing(stranger.firestore(),'demo-anilog','owner',recovery.slice(0,1),()=>{},()=>{}));
  const privateGame = doc(db, gameJournal, gameId);
  const publicGame = doc(db, projectionPath);
  await allowed(setDoc(publicGame, sharedGame));
  const anime = doc(db, userPath + '/animeList/bulk-test');
  await allowed(setDoc(privateGame, { ...sharedGame, shareOnProfile: true, notes: 'Private', steamPlaytime: { minutes: 165 } }));
  await allowed(setDoc(anime, { updatedAt: 1, status: 'planned' }));
  const mixed = [{ id: gameId, updatedAt: 1 }, { id: anime.id, updatedAt: 1 }];
  await allowed(updateSelection(...args, mixed, 'completed'));
  const after = (await getDoc(privateGame)).data();
  assert.equal(after.completedAt, sharedGame.completedAt);
  assert.equal(after.notes, 'Private');
  assert.equal(after.steamPlaytime.minutes, 165);
  assert.equal((await getDoc(anime)).data().status, 'completed');
  assert.equal((await getDoc(publicGame)).data().status, 'completed');
  await assert.rejects(updateSelection(...args, mixed, 'planned'), /Selection changed/);
  const editGame = async action => updateSelection(...args, [{ id: gameId, updatedAt: (await getDoc(privateGame)).data().updatedAt }], action);
  await allowed(editGame('watching'));
  assert.equal((await getDoc(publicGame)).data().status, 'playing');
  assert.equal((await getDoc(publicGame)).data().completedAt, undefined);
  const undoPause=await editGame('paused');
  assert.equal((await getDoc(publicGame)).data().status,'paused');
  assert.equal(await undoPause(),true);
  assert.equal((await getDoc(publicGame)).data().status,'playing');
  const undoDrop=await editGame('dropped');
  assert.equal((await getDoc(privateGame)).data().status,'dropped');
  assert.equal(await undoDrop(),true);
  await allowed(editGame('hide'));
  assert.equal((await getDoc(publicGame)).exists(), false);
  assert.equal((await getDoc(privateGame)).data().shareOnProfile, false);
  assert.equal((await getDoc(privateGame)).data().hiddenFromStats, true);
  await updateDoc(privateGame, { linkedVnId: 'v1' });
  await assert.rejects(editGame('planned'), /Selection changed/);
  await deleteDoc(privateGame);
  await deleteDoc(anime);
  const legacy = env.authenticatedContext('legacy').firestore();
  await allowed(updateDoc(doc(legacy, `${root}/users/legacy`), { libraryPublic: true }));
  await denied(updateDoc(doc(legacy, `${root}/users/legacy`), { top10: ['changed'] }));
  await denied(updateDoc(doc(owner.firestore(), userPath), { streak: 9 }));
  await allowed(setDoc(doc(env.authenticatedContext('new-user').firestore(), `${root}/users/new-user`), { uid: 'new-user', username: 'New user', libraryPublic: false }));
  await allowed(setDoc(doc(owner.firestore(), `${userPath}/publicLibrary/anilist:20`), { kitsuId: 'anilist:20', title: 'Naruto', status: 'completed' }));
  await denied(updateDoc(doc(owner.firestore(), `${userPath}/publicLibrary/anilist:20`), { notes: 'leak' }));
  await denied(updateDoc(doc(owner.firestore(), `${userPath}/publicLibrary/anilist:20`), { personalTags: ['leak'] }));
  const narutoPublic = client => doc(client.firestore(), `${userPath}/publicLibrary/anilist:20`);
  for (const path of [projectionPath, `${userPath}/publicLibrary/anilist:20`]) {
    const ref = doc(owner.firestore(), path);
    if (path === projectionPath) await allowed(setDoc(ref, sharedGame));
    await allowed(updateDoc(ref, { franchiseName: 'My series' }));
    assert.equal((await allowed(getDoc(doc(guest.firestore(), path)))).get('franchiseName'), 'My series');
    await denied(updateDoc(doc(stranger.firestore(), path), { franchiseName: 'Other' }));
    for (const franchiseName of [' ', 'x'.repeat(121), { notes: 'secret' }, 42]) await denied(updateDoc(ref, { franchiseName }));
    await denied(updateDoc(ref, { hiddenFromStats: true }));
    if (path === projectionPath) await allowed(deleteDoc(ref));
  }
  await denied(updateDoc(narutoPublic(owner), { skipFillerOnRewatches: true }));
  for (const patch of [
    { skippedAnimeFiller: { notes: 'leak' } }, { skippedAnimeFiller: '26, note' }, { skippedAnimeFiller: '26, 0' },
    { skippedAnimeFiller: '26, '.repeat(1000) + '27' }, { skippedAnimeFiller: '26', skipFillerOnRewatches: 'yes' },
    { skippedAnimeFiller: '26', mediaType: 'manga' }, { skippedAnimeFiller: '26', showType: 'MoViE' },
  ]) await denied(updateDoc(narutoPublic(owner), patch));
  const mangaLog = doc(owner.firestore(), userPath + '/publicLibrary/manga:1');
  await allowed(setDoc(mangaLog, {kitsuId:'manga:1',title:'Book',mediaType:'manga',status:'watching',readingTimeHours:1.75}));
  assert.equal((await allowed(getDoc(doc(guest.firestore(), userPath+'/publicLibrary/manga:1')))).get('readingTimeHours'),1.75);
  for (const value of [-1, 100001, '2']) await denied(updateDoc(mangaLog,{readingTimeHours:value}));
  await denied(updateDoc(narutoPublic(owner),{readingTimeHours:2}));
  await allowed(deleteDoc(mangaLog));
  const filler = { skippedAnimeFiller: '26, 97, 101–106', skipFillerOnRewatches: true };
  await allowed(updateDoc(narutoPublic(owner), filler));
  assert.equal((await allowed(getDoc(narutoPublic(guest)))).get('skippedAnimeFiller'), filler.skippedAnimeFiller);
  await denied(updateDoc(narutoPublic(stranger), { skippedAnimeFiller: '26' }));
  const projection = { kitsuId: 'anilist:20', title: 'Naruto', status: 'completed' };
  await allowed(setDoc(narutoPublic(owner), projection));
  assert.equal((await allowed(getDoc(narutoPublic(guest)))).get('skippedAnimeFiller'), undefined);
  await allowed(updateDoc(narutoPublic(owner), filler));
  const journalPath = `${userPath}/animeList/v20`;
  await allowed(setDoc(doc(owner.firestore(), journalPath), { kitsuId: 'v20', title: 'Visual novel', status: 'watching', vnJournal: { version: 1, revision: 1, runs: [{ bookmark: 'PRIVATE SPOILER' }] } }));
  await denied(getDoc(doc(guest.firestore(), journalPath)));
  await denied(getDoc(doc(stranger.firestore(), journalPath)));
  await denied(setDoc(doc(owner.firestore(), `${userPath}/publicLibrary/v20`), { kitsuId: 'v20', title: 'Visual novel', status: 'watching', vnJournal: { version: 1 } }));
  await denied(setDoc(doc(owner.firestore(), `${userPath}/publicLibrary/v20`), { kitsuId: 'v20', title: 'Visual novel', status: 'watching', ...filler }));
  await allowed(getDocs(collection(guest.firestore(), `${userPath}/publicLibrary`)));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryPublic: false }));
  await denied(getDoc(doc(guest.firestore(), `${userPath}/publicLibrary/anilist:20`)));
  await denied(getDocs(collection(stranger.firestore(), `${userPath}/publicLibrary`)));
  await denied(updateDoc(doc(stranger.firestore(), userPath), { libraryPublic: true }));
  await allowed(setDoc(doc(owner.firestore(), identityPath), identity));
  await allowed(getDoc(doc(guest.firestore(), identityPath)));
  await denied(updateDoc(doc(owner.firestore(), identityPath), { revision: 2, privateSettings: {} }));
  for (const patch of [{ bio: 'x'.repeat(2001) }, { accent: 'url(evil)' }, { modules: ['bio', 'bio'] }, { modules: ['journal'] }, { avatar: { ...image, zoom: 99 } }, { banner: { ...image, url: 'javascript:alert(1)' } }, { avatar: { ...image, url: 'https://s4XanilistXco/evil' } }, { avatar: { ...image, path: 'profile-images/stranger/abc.webp', url: 'https://firebasestorage.googleapis.com/v0/b/demo-anilog.appspot.com/o/profile-images%2Fstranger%2Fabc.webp?alt=media' } }]) {
    await denied(updateDoc(doc(owner.firestore(), identityPath), { ...patch, revision: 2 }));
  }
  const favorite = { id: 'anilist:20', title: 'Naruto', source: 'anilist', kind: 'anime', imageUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx20.jpg' };
  await denied(updateDoc(doc(owner.firestore(), identityPath), { revision: 2, mediaLayout: 'invalid' }));
  await allowed(updateDoc(doc(owner.firestore(), identityPath), { revision: 2, mediaLayout: 'combined' }));
  await denied(updateDoc(doc(owner.firestore(), identityPath), { revision: 2 }));
  const showcasePath = `${identityPath}/showcases/anime`;
  await allowed(setDoc(doc(owner.firestore(), showcasePath), { revision: 2, items: [favorite] }));
  await allowed(getDoc(doc(guest.firestore(), showcasePath)));
  await denied(setDoc(doc(stranger.firestore(), showcasePath), { revision: 2, items: [favorite] }));
  for (const items of [Array(9).fill(favorite), [{ ...favorite, notes: 'private' }], [{ ...favorite, source: 'vndb' }]]) {
    await denied(setDoc(doc(owner.firestore(), showcasePath), { revision: 2, items }));
  }
  const full = {
    anime: Array.from({ length: 8 }, (_, i) => ({ ...favorite, id: `anilist:${i + 1}` })),
    vn: Array.from({ length: 8 }, (_, i) => ({ ...favorite, id: `vndb:v${i + 1}`, source: 'vndb', kind: 'vn' })),
    characters: Array.from({ length: 8 }, (_, i) => ({ ...favorite, id: `anilist:${i + 1}`, kind: 'characters' })),
  };
  full.characters[0].title='Example\n[Manga · Supporting] Example series\nWhy I like them';
  const batch = writeBatch(owner.firestore());
  batch.update(doc(owner.firestore(), identityPath), { revision: 3 });
  for (const [kind, items] of Object.entries(full)) batch.set(doc(owner.firestore(), `${identityPath}/showcases/${kind}`), { revision: 3, items });
  await allowed(batch.commit());
  await denied(setDoc(doc(owner.firestore(), showcasePath), { revision: 2, items: [] }));
  const appearance = { themeId: 'neon', viewMode: 'grid', density: 'comfortable', showTrail: true, showQuickTip: true, sidebarCollapsed: false };
  await allowed(setDoc(doc(owner.firestore(), 'artifacts/demo-anilog/privateUsers/owner/settings/appearance'), appearance));
  await allowed(updateDoc(doc(owner.firestore(), 'artifacts/demo-anilog/privateUsers/owner/settings/appearance'), { themeId: 'monochrome' }));
  await denied(updateDoc(doc(owner.firestore(), userPath), { settings: appearance }));
  const friend = env.authenticatedContext('friend');
  const anonymous = env.authenticatedContext('anonymous', { firebase: { sign_in_provider: 'anonymous' } });
  const activity = `${root}/activity`;
  const post = `${activity}/privacy-shared`, oldUpdate = `${activity}/privacy-legacy`, thread = `${post}/interactions/privacy-comment`;
  const shared = client => getDocs(query(collection(client.firestore(), activity), where('userId', '==', 'owner'), where('sharedBy', '==', 'owner'), limit(20)));
  const followerActivity = client => getDocs(query(collection(client.firestore(), activity), where('userId', '==', 'owner'), where('sharedBy', '==', 'owner'), where('audience', '==', 'followers'), limit(20)));
  const record = { userId: 'owner', type: 'text_post', sharedBy: 'owner' };
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), userPath), { uid: 'owner', username: 'Owner', friends: [{ uid: 'friend', username: 'Friend' }] });
    await setDoc(doc(ctx.firestore(), `${root}/users/friend`), { uid: 'friend', username: 'Friend', friends: ['owner'] });
    await setDoc(doc(ctx.firestore(), `${root}/users/stranger`), { uid: 'stranger', username: 'Stranger', followingIds: ['owner'] });
    await setDoc(doc(ctx.firestore(), oldUpdate), { userId: 'owner', type: 'progress' });
  });
  await allowed(setDoc(doc(owner.firestore(), post), record));
  const projected = client => getDocs(collection(client.firestore(), `${userPath}/publicLibrary`));
  await allowed(projected(friend));
  assert.equal((await allowed(getDoc(narutoPublic(friend)))).get('skippedAnimeFiller'), filler.skippedAnimeFiller);
  await denied(projected(stranger));
  await denied(getDoc(narutoPublic(stranger)));
  await denied(projected(guest));
  await denied(projected(anonymous));
  await denied(getDocs(collection(friend.firestore(), `${userPath}/animeList`)));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryPublic: false }));
  await denied(projected(friend));
  await denied(updateDoc(doc(owner.firestore(), userPath), { libraryVisibility: 'public' }));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryVisibility: 'private', libraryPublic: false }));
  await denied(projected(friend));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryVisibility: 'public', libraryPublic: true }));
  await allowed(projected(guest));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryVisibility: 'friends', libraryPublic: false }));
  await allowed(projected(friend));
  await denied(projected(stranger));
  // Games follow the same audience and never expose the private Steam source.
  await denied(setDoc(doc(owner.firestore(), projectionPath), { ...sharedGame, steamPlaytime: { minutes: 165 } }));
  await allowed(setDoc(doc(owner.firestore(), projectionPath), sharedGame));
  await allowed(getDocs(collection(friend.firestore(), `${userPath}/sharedGames`)));
  await denied(getDocs(collection(stranger.firestore(), `${userPath}/sharedGames`)));
  await denied(getDoc(doc(guest.firestore(), projectionPath)));
  await allowed(deleteDoc(doc(owner.firestore(), projectionPath)));
  await denied(setDoc(doc(owner.firestore(), `${activity}/invalid`), { ...record, type: 'progress' }));
  await denied(updateDoc(doc(owner.firestore(), post), { sharedBy: 'friend' }));
  await denied(updateDoc(doc(owner.firestore(), post), { userId: 'friend' }));
  await allowed(getDoc(doc(owner.firestore(), oldUpdate)));
  await denied(getDoc(doc(friend.firestore(), oldUpdate)));
  await denied(getDocs(collection(guest.firestore(), activity)));
  await denied(getDoc(doc(anonymous.firestore(), post)));
  await denied(getDoc(doc(guest.firestore(), post)));
  await denied(shared(stranger));
  await allowed(shared(friend));
  const newUpdate = `${activity}/follower-progress`;
  const newPost = `${activity}/follower-post`;
  const followerUpdate = { ...record, audience: 'followers', type: 'progress', animeTitle: 'Naruto', animeKitsuId: 'anilist:20', animeImageUrl: '', context: 'watched episode 8 of', timestamp: serverTimestamp() };
  await allowed(setDoc(doc(owner.firestore(), newUpdate), followerUpdate));
  await allowed(setDoc(doc(owner.firestore(), newPost), { ...record, audience: 'followers', noteContent: 'An intentionally shared post' }));
  await denied(setDoc(doc(owner.firestore(), `${activity}/follower-note`), { ...followerUpdate, type: 'note' }));
  await denied(setDoc(doc(owner.firestore(), `${activity}/follower-extra-fields`), { ...followerUpdate, noteContent: 'A private note' }));
  await denied(updateDoc(doc(owner.firestore(), post), { audience: 'followers' }));
  await denied(setDoc(doc(owner.firestore(), oldUpdate), followerUpdate));
  assert.deepEqual((await allowed(followerActivity(stranger))).docs.map(item => item.id), ['follower-post', 'follower-progress']);
  await denied(getDoc(doc(stranger.firestore(), oldUpdate)));
  await denied(getDoc(doc(stranger.firestore(), post)));
  await denied(followerActivity(guest));
  await denied(followerActivity(anonymous));
  await denied(followerActivity(env.authenticatedContext('legacy')));
  const followerReply = `${newUpdate}/interactions/follower-reply`;
  const reply = { userId: 'stranger', username: 'Stranger', type: 'comment', text: 'Watching too', timestamp: serverTimestamp() };
  await allowed(setDoc(doc(stranger.firestore(), followerReply), reply));
  await allowed(updateDoc(doc(stranger.firestore(), followerReply), { text: 'Edited reply' }));
  await denied(updateDoc(doc(stranger.firestore(), followerReply), { text: 'a'.repeat(501) }));
  await denied(updateDoc(doc(stranger.firestore(), followerReply), { text: '   ' }));
  await denied(updateDoc(doc(stranger.firestore(), followerReply), { text: 'Valid edit', username: 'Edited name' }));
  await denied(updateDoc(doc(friend.firestore(), followerReply), { text: 'Edited by someone else' }));
  await denied(setDoc(doc(stranger.firestore(), `${newUpdate}/interactions/like_stranger`), reply));
  await denied(setDoc(doc(stranger.firestore(), `${newUpdate}/interactions/future-date`), { ...reply, timestamp: new Date(Date.now() + 60_000) }));
  const reactions = `${newUpdate}/interactions`;
  const noticePath = interactionId => `${root}/followInboxes/owner/items/react_follower-progress_${interactionId}`;
  const reactionNotice = (interactionId, kind) => ({
    userId: 'stranger', username: 'Stranger', direction: 'incoming', timestamp: serverTimestamp(),
    kind, activityId: 'follower-progress', interactionId,
  });
  const notify = (interactionId, type, extra = {}) => {
    const client = stranger.firestore();
    const batch = writeBatch(client);
    batch.set(doc(client, `${reactions}/${interactionId}`), { type, userId: 'stranger', username: 'Stranger', timestamp: serverTimestamp(), ...extra });
    batch.set(doc(client, noticePath(interactionId)), reactionNotice(interactionId, type));
    return batch.commit();
  };
  await denied(setDoc(doc(stranger.firestore(), noticePath('not-written')), reactionNotice('not-written', 'like')));
  await allowed(notify('like_stranger', 'like'));
  await denied(notify('another-like', 'like'));
  await denied(notify('like_friend', 'like'));
  await denied(notify('oversized-reply', 'comment', { text: 'a'.repeat(501) }));
  await denied(notify('empty-reply', 'comment', { text: '  ' }));
  await allowed(notify('reply-notice', 'comment', { text: 'Great episode' }));
  await allowed(getDoc(doc(owner.firestore(), noticePath('reply-notice'))));
  await denied(getDoc(doc(friend.firestore(), noticePath('reply-notice'))));
  await denied(deleteDoc(doc(stranger.firestore(), noticePath('like_stranger'))));
  const unlike = writeBatch(stranger.firestore());
  unlike.delete(doc(stranger.firestore(), `${reactions}/like_stranger`));
  unlike.delete(doc(stranger.firestore(), noticePath('like_stranger')));
  await allowed(unlike.commit());
  assert.equal((await getDoc(doc(owner.firestore(), noticePath('like_stranger')))).exists(), false);
  const titleReviews = (client, mediaId) => getDocs(query(collection(client.firestore(), activity),
    where('userId', '==', 'owner'), where('sharedBy', '==', 'owner'), where('type', '==', 'micro_review'),
    where('animeKitsuId', '==', mediaId), limit(12)));
  const reviewPath = `${activity}/tile-review`;
  await allowed(setDoc(doc(owner.firestore(), reviewPath), { ...record, type: 'micro_review', animeKitsuId: 'anilist:20', spoiler: true, noteContent: 'A review' }));
  await allowed(setDoc(doc(owner.firestore(), `${activity}/tile-review-vn`), { ...record, type: 'micro_review', animeKitsuId: 'v20' }));
  assert.deepEqual((await titleReviews(friend, 'anilist:20')).docs.map(item => item.id), ['tile-review']);
  assert.deepEqual((await titleReviews(friend, 'v20')).docs.map(item => item.id), ['tile-review-vn']);
  assert.ok((await titleReviews(friend, '20')).empty);
  await denied(titleReviews(stranger, 'anilist:20'));
  await denied(titleReviews(anonymous, 'anilist:20'));
  const tileEntry = client => getDoc(doc(client.firestore(), `${userPath}/publicLibrary/anilist:20`));
  await allowed(tileEntry(friend));
  await denied(tileEntry(stranger));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryVisibility: 'private', libraryPublic: false }));
  await denied(tileEntry(friend));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryVisibility: 'public', libraryPublic: true }));
  await allowed(tileEntry(stranger));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { libraryVisibility: 'friends', libraryPublic: false }));
  await denied(getDocs(query(collection(friend.firestore(), activity), where('userId', '==', 'owner'))));
  await allowed(setDoc(doc(friend.firestore(), thread), { userId: 'friend', username: 'Friend', type: 'comment', text: 'Hello', timestamp: serverTimestamp() }));
  await denied(getDoc(doc(guest.firestore(), thread)));
  await denied(getDoc(doc(stranger.firestore(), thread)));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { friends: [], followingIds: [] }));
  await denied(projected(friend));
  await denied(shared(friend));
  await denied(getDoc(doc(friend.firestore(), thread)));
  await allowed(followerActivity(friend));
  await allowed(updateDoc(doc(stranger.firestore(), `${root}/users/stranger`), { followingIds: [] }));
  await denied(followerActivity(stranger));
  await denied(getDoc(doc(stranger.firestore(), followerReply)));
  await denied(updateDoc(doc(stranger.firestore(), followerReply), { text: 'Edit after unfollowing' }));
  await allowed(updateDoc(doc(owner.firestore(), userPath), { usernameSearch: 'owner' }));
  await denied(updateDoc(doc(owner.firestore(), userPath), { usernameSearch: 'stranger' }));
  const prefix = query(collection(guest.firestore(), `${root}/users`), where('usernameSearch', '>=', 'ow'), where('usernameSearch', '<=', 'ow\u{10ffff}'), limit(12));
  assert.ok((await getDocs(prefix)).docs.some(item => item.id === 'owner'));
  const inbox = uid => `${root}/followInboxes/${uid}/items`;
  const inbound = `${inbox('friend')}/in_owner`, outbound = `${inbox('owner')}/out_friend`;
  const notice = { direction: 'incoming', userId: 'owner', username: 'Owner', timestamp: serverTimestamp() };
  await denied(setDoc(doc(owner.firestore(), inbound), notice));
  const follow = writeBatch(owner.firestore());
  follow.update(doc(owner.firestore(), userPath), { friends: [{ uid: 'friend', username: 'Friend' }], followingIds: ['friend'] });
  follow.set(doc(owner.firestore(), inbound), notice);
  follow.set(doc(owner.firestore(), outbound), { direction: 'outgoing', userId: 'friend', username: 'Friend', timestamp: serverTimestamp() });
  await allowed(follow.commit());
  await allowed(getDocs(collection(friend.firestore(), inbox('friend'))));
  await allowed(getDoc(doc(owner.firestore(), outbound)));
  await denied(getDoc(doc(owner.firestore(), inbound)));
  await denied(getDocs(collection(stranger.firestore(), inbox('friend'))));
  await denied(getDoc(doc(guest.firestore(), inbound)));
  await denied(getDoc(doc(anonymous.firestore(), inbound)));
  await denied(setDoc(doc(owner.firestore(), inbound), notice));
  await denied(setDoc(doc(friend.firestore(), outbound), { ...notice, userId: 'friend', username: 'Friend' }));
  const path = 'profile-images/owner/test.webp';
  await allowed(owner.storage().ref(path).put(new Uint8Array([1, 2, 3]), { contentType: 'image/webp' }));
  await allowed(guest.storage().ref(path).getDownloadURL());
  await denied(guest.storage().ref('profile-images/owner').listAll());
  await denied(stranger.storage().ref('profile-images/owner/other.webp').put(new Uint8Array([1]), { contentType: 'image/webp' }));
  await denied(guest.storage().ref('profile-images/owner/guest.webp').put(new Uint8Array([1]), { contentType: 'image/webp' }));
  await denied(owner.storage().ref('profile-images/owner/invalid.webp').put(new Uint8Array([1]), { contentType: 'image/svg+xml' }));
  await denied(owner.storage().ref('profile-images/owner/huge.webp').put(new Uint8Array(5 * 1024 * 1024 + 1), { contentType: 'image/webp' }));
  await denied(owner.storage().ref(path).put(new Uint8Array([4]), { contentType: 'image/webp' }));
  await denied(stranger.storage().ref(path).delete());
  await allowed(owner.storage().ref(path).delete());
  // Exercise quick planning using the real private journal, activity and projection rules.
  async function buildService(name) {
    let source = (await serviceSource(name)).replace("'firebase/firestore'", JSON.stringify(import.meta.resolve('firebase/firestore')));
    source=source.replace("'../server/steam-media.mjs'",JSON.stringify(new URL('../server/steam-media.mjs',import.meta.url).href));
    for (const dep of ['profile','community-activity','game-library','tracking']) {
      if (source.includes("'./" + dep + "'")) source = source.replace("'./" + dep + "'", JSON.stringify(await buildService(dep)));
    }
    return moduleUrl(source);
  }
  const { planTitle } = await import(await buildService('quick-plan'));
  const planArgs = [...args, 'Planner'];
  const feedForOwner = () => getDocs(query(collection(db, root + '/activity'), where('userId', '==', 'owner')));
  const beforePlan = (await feedForOwner()).size;
  for (const [id,mediaType] of [['anilist:91','anime'],['manga:91','manga'],['v91','vn']]) {
    const title = { id, mediaType, canonicalTitle: 'Test title', episodeCount: 12, chapterCount: mediaType === 'manga' ? 20 : 0 };
    assert.equal(await allowed(planTitle(...planArgs, title)), true);
    const target = doc(db, userPath + '/animeList/' + id);
    assert.equal((await getDoc(target)).data().status,'planned');
    await updateDoc(target, { score: 9, watchedEpisodes: 4, notes: 'Do not overwrite' });
    assert.equal(await allowed(planTitle(...planArgs, title)), false);
    assert.equal((await getDoc(target)).data().notes, 'Do not overwrite');
    assert.equal((await getDoc(target)).data().watchedEpisodes, 4);
  }
  const {saveQuickProgress} = await import(await buildService('quick-progress'));
  for (const id of ['anilist:91','manga:91','v91']) {
    const target=doc(db,userPath+'/animeList/'+id);
    await updateDoc(target,{status:'watching',hiddenFromStats:true});
    const changed=await allowed(saveQuickProgress(...planArgs,id));
    assert.equal(changed.activityId,null);
    assert.equal(await allowed(changed.undo()),true);
    assert.equal((await getDoc(target)).data().watchedEpisodes,4);
  }
  const plannedGame = {id:'game:steam:1372280',title:'Example Game',mediaType:'game'};
  assert.equal(await allowed(planTitle(...planArgs, plannedGame)),true);
  const plannedLog = doc(db, gameJournal, plannedGame.id);
  assert.equal((await getDoc(plannedLog)).data().status,'planned');
  await denied(getDoc(doc(stranger.firestore(),gameJournal,plannedGame.id)));
  assert.equal((await feedForOwner()).size,beforePlan+3,'only new anime, manga and VN additions create activity');
  const {publishExistingGames,saveGameLog}=await import(await buildService('game-library'));
  const sharedPlan=doc(db,userPath+'/sharedGames/'+plannedGame.id);
  assert.equal((await getDoc(sharedPlan)).data().status,'planned');
  const migrate=()=>publishExistingGames(...args,[plannedGame.id,'game:steam:99998']);
  await deleteDoc(sharedPlan);
  await updateDoc(plannedLog,{shareOnProfile:false,notes:'private note',steamPlaytime:{steamId:'private-id'},playtimeMinutes:125});
  const obsoleteId='game:steam:412020';
  await setDoc(doc(db,gameJournal,obsoleteId),{...(await getDoc(plannedLog)).data(),title:'Metro Exodus'});
  await allowed(publishExistingGames(...args,[obsoleteId]));
  assert.equal((await getDoc(doc(db,userPath+'/sharedGames/'+obsoleteId))).exists(),false);
  const revision=(await getDoc(plannedLog)).data().updatedAt;
  await allowed(migrate());
  const publishedPlan=(await getDoc(sharedPlan)).data();
  assert.equal(publishedPlan.playtimeMinutes,125);
  assert.equal(publishedPlan.updatedAt,revision);
  assert.equal(publishedPlan.notes,undefined);
  assert.equal(publishedPlan.steamPlaytime,undefined);
  await allowed(migrate());
  const visible=(await getDoc(plannedLog)).data();
  assert.equal(visible.shareOnProfile,true);
  assert.equal(visible.profileShareSource,'automatic');
  assert.equal(publishedPlan.profileShareSource,undefined);
  await allowed(saveGameLog(...args,plannedGame.id,visible,{...visible,hiddenFromStats:true,playtimeMinutes:180},{postActivity:true}));
  await allowed(migrate());
  assert.equal((await getDoc(sharedPlan)).exists(),false);
  const hidden=(await getDoc(plannedLog)).data();
  await allowed(saveGameLog(...args,plannedGame.id,hidden,{...hidden,hiddenFromStats:false,playtimeMinutes:125},{postActivity:true}));
  assert.equal((await getDoc(sharedPlan)).data().playtimeMinutes,125);
  await deleteDoc(sharedPlan);
  await updateDoc(plannedLog,{shareOnProfile:false,linkedVnId:'v99'});
  await allowed(migrate());
  assert.equal((await getDoc(sharedPlan)).exists(),false);
  assert.equal((await feedForOwner()).size,beforePlan+3);
  assert.ok(assertions >= 40);
  console.log(`${assertions} security assertions passed against local Firestore and Storage emulators.`);
} finally { await env.cleanup(); }
