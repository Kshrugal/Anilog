import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../services/community-activity.ts', import.meta.url), 'utf8');
const profileSource = await readFile(new URL('../services/profile.ts', import.meta.url), 'utf8');
const code = ts.transpile((profileSource + '\n' + source).replace(/^import .*\n/gm, '').replace(/^export /gm, ''), { target: ts.ScriptTarget.ES2022 });
const listeners = [];
let readHistory;
const service = runInNewContext(code + '\n({ followedIds, followingPeople, groupProgressActivity, subscribeCommunityActivity });', {
  collection: (_db, path) => path, doc: (_db, path) => path, limit: count => ({ count }), orderBy: (...order) => ({ order }),
  where: (...filter) => ({ filter }), query: (...args) => args, startAfter: after => ({ after }),
  getDocsFromServer: request => readHistory(request),
  onSnapshot: (request, ...args) => {
    const [callback, fail] = args.slice(-2);
    const listener = { request, callback, fail, stopped: false };
    listeners.push(listener);
    return () => { listener.stopped = true; };
  },
});
assert.deepEqual(Array.from(service.followedIds(['a', { uid: 'b' }, 'a', null, { uid: 'invalid/path' }])), ['a', 'b']);
const legacyFriends = [{ uid: 'a', username: 'Alice' }, 'stale'];
const following = service.followingPeople({ followingIds: ['a', 'missing-in-legacy'], friends: legacyFriends });
assert.deepEqual(Array.from(following, person => [person.uid, person.username]), [['a', 'Alice'], ['missing-in-legacy', 'AniLog member']]);
assert.deepEqual(Array.from(service.followingPeople({ friends: legacyFriends }), person => person.uid), ['a', 'stale']);
assert.equal(service.followingPeople({ followingIds: [], friends: legacyFriends }).length, 0);
const gameProgress = (id, seconds, context) => ({ id, type: 'progress', userId: 'friend', animeKitsuId: 'game:steam:1902690', context, timestamp: { seconds } });
const gameEvents = service.groupProgressActivity([
  gameProgress('a', 100, 'played 1h of'), gameProgress('b', 200, 'played 30m of'),
  gameProgress('c', 300, 'played 5m of'), gameProgress('d', 87000, 'played 15m of'),
]);
assert.equal(gameEvents.length, 2);
assert.equal(gameEvents[1].context, 'played 1h 35m of');
assert.deepEqual(Array.from(gameEvents[1].progressUpdates, update => update.value), [60, 30, 5]);
const published = [];
const stop = service.subscribeCommunityActivity({}, 'demo', 'me', ['me', 'friend'], 2, items => published.push(items), assert.fail);
assert.equal(listeners.length, 2);
assert.equal(listeners[0].request[1].filter[2], 'me');
const snapshot = (id, seconds, nanoseconds) => ({ id, data: () => ({ timestamp: { seconds, nanoseconds } }) });
const live = (...docs) => ({ metadata: { fromCache: false }, docs });
const profile = (friends, fromCache = false) => ({ metadata: { fromCache }, data: () => ({ friends }) });
listeners[1].callback(profile(['me'], true));
assert.equal(listeners.length, 2, 'cache alone cannot grant a mutual feed');
listeners[1].callback(profile([]));
assert.equal(listeners.length, 3);
assert.equal(listeners[2].request[2].filter[0], 'sharedBy');
assert.deepEqual(listeners[2].request[3].filter, ['audience', '==', 'followers']);
listeners[2].callback({ metadata: { fromCache: true }, docs: [snapshot('newest', 5, 9)] });
assert.equal(published.length, 0);
listeners[2].callback(live(snapshot('newest', 5, 9)));
listeners[0].callback({ docs: [snapshot('middle', 5, 5), snapshot('old', 4, 0)] });
assert.deepEqual(Array.from(published.at(-1), item => item.id), ['newest', 'middle']);
listeners[1].callback(profile(['me']));
assert.equal(listeners[2].stopped, true);
listeners[3].callback(live(snapshot('newest', 5, 9), snapshot('legacy-post', 5, 7)));
assert.deepEqual(Array.from(published.at(-1), item => item.id), ['newest', 'legacy-post']);
listeners[1].callback(profile([]));
assert.deepEqual(Array.from(published.at(-1), item => item.id), ['middle', 'old']);
listeners[3].callback(live(snapshot('stale-legacy', 6, 0)));
assert.deepEqual(Array.from(published.at(-1), item => item.id), ['middle', 'old']);
listeners[4].callback(live(snapshot('newest', 5, 9)));
assert.deepEqual(Array.from(published.at(-1), item => item.id), ['newest', 'middle']);
listeners[4].fail({ code: 'permission-denied' });
assert.deepEqual(Array.from(published.at(-1), item => item.id), ['middle', 'old']);
stop();
assert.ok(listeners.every(listener => listener.stopped));
service.subscribeCommunityActivity({}, 'demo', '', [], 2, items => assert.equal(items.length, 0), assert.fail);
assert.equal(listeners.length, 5);
console.log('Community activity scope, merge order, empty state, and cleanup passed.');

const states = [], historyFeed = [];
const paging = service.subscribeCommunityActivity({}, 'demo', 'me', ['friend'], 25, items => historyFeed.push(items), assert.fail, state => states.push(state));
listeners.at(-1).callback(profile(['me']));
const activeFeed = listeners.at(-1);
const recent = Array.from({ length: 25 }, (_, offset) => snapshot(`entry-${String(offset).padStart(3, '0')}`, 100 - offset, 0));
activeFeed.callback(live(...recent));
assert.equal(historyFeed.at(-1).length, 25);
assert.equal(states.at(-1), 'idle');
const olderDoc = snapshot('entry-025', 75, 0);
readHistory = async request => {
  assert.equal(request.find(item => item.after).after.id, recent.at(-1).id);
  assert.equal(request.at(-1).count, 25);
  return { docs: [olderDoc] };
};
await paging.loadMore();
assert.equal(historyFeed.at(-1).at(-1).id, olderDoc.id);
assert.equal(states.at(-1), 'end');
listeners.find(listener => listener.request === 'artifacts/demo/public/data/users/friend' && !listener.stopped).callback(profile([]));
assert.equal(historyFeed.at(-1).length, 0, 'changing visibility discards all older mutual-only pages');
const followerFeed = listeners.at(-1);
followerFeed.callback(live(...recent));
let resolveHistory;
readHistory = () => new Promise(resolve => { resolveHistory = resolve; });
const pending = paging.loadMore();
followerFeed.callback({ metadata: { fromCache: true }, docs: recent });
resolveHistory({ docs: [olderDoc] });
await pending;
assert.equal(historyFeed.at(-1).length, 0, 'late authorized pages cannot repopulate an invalidated stream');
paging();

const chapter = (id, context, seconds) => ({ id, context, type: 'progress', userId: 'me', animeKitsuId: 'manga:30013', timestamp: { seconds } });
const chapterGroup = service.groupProgressActivity([
  chapter('manga-first', 'read chapter 12 of', 100),
  chapter('manga-range', 'read chapters 13–15 of', 200),
  chapter('manga-last', 'read chapter 16 of', 300),
  chapter('later', 'read chapter 17 of', 90_000),
]);
assert.equal(chapterGroup[0].context, 'read chapter 17 of');
assert.equal(chapterGroup[1].id, 'manga-first');
assert.equal(chapterGroup[1].context, 'read chapters 12–16 of');
assert.deepEqual(Array.from(chapterGroup[1].progressUpdates, update => [update.start, update.value]), [[12, 12], [13, 15], [16, 16]]);

const progress = (id, episode, seconds, overrides = {}) => ({
  id, userId: 'me', animeKitsuId: 'anilist:20', type: 'progress',
  context: `watched episode ${episode} of`, timestamp: { seconds }, ...overrides,
});
const episodeOne = progress('one', 1, 100, { context: 'watched ep 1' });
const otherTitle = progress('other', 2, 200, { animeKitsuId: 'anilist:21' });
const otherUser = progress('friend', 2, 300, { userId: 'friend' });
const vnProgress = progress('vn', 20, 400, { context: 'read 20% of' });
const two = progress('two', 2, 86500); // Exactly 24 hours later.
const three = progress('three', 3, 86600);
const four = progress('four', 4, 173001); // 24 hours and one second later.
const six = progress('six', 6, 173100);
const repeat = progress('repeat', 1, 173200);
const grouped = service.groupProgressActivity([three, four, vnProgress, repeat, otherUser, six, two, episodeOne, otherTitle]);
assert.deepEqual(Array.from(grouped, item => item.id), ['repeat', 'six', 'four', 'one', 'vn', 'friend', 'other']);
assert.equal(grouped[3].context, 'watched episodes 1–3 of');
assert.equal(grouped[3].timestamp.seconds, three.timestamp.seconds);
assert.deepEqual(Array.from(grouped[3].progressUpdates, update => update.id), ['one', 'two', 'three']);
assert.equal(episodeOne.context, 'watched ep 1');
assert.equal(service.groupProgressActivity([episodeOne, { ...two, sharedBy: 'me' }]).length, 2);
assert.equal(service.groupProgressActivity([episodeOne, { ...two, timestamp: null }]).length, 2);
console.log('Episode sessions preserve order and threads across titles, audiences, and time gaps.');

const reading = (id, percent, seconds, overrides = {}) => ({
  ...progress(id, percent, seconds),
  animeKitsuId: 'v17',
  context: `read ${percent}% of`,
  ...overrides,
});
const read15 = reading('read15', 15, 1000);
const read20 = reading('read20', 20, 1100);
const read27 = reading('read27', 27, 87501);
const readingReset = reading('reread5', 5, 87600);
const otherNovel = reading('other-vn', 25, 1050, { animeKitsuId: 'v18' });
const novels = service.groupProgressActivity([read27, read20, readingReset, read15, otherNovel]);
assert.deepEqual(Array.from(novels, item => item.id), ['reread5', 'read27', 'read15', 'other-vn']);
assert.equal(novels[2].context, 'read up to 20% of');
assert.equal(novels[2].progressKind, 'reading');
assert.deepEqual(Array.from(novels[2].progressUpdates, update => [update.id, update.value]), [['read15', 15], ['read20', 20]]);
assert.equal(service.groupProgressActivity([read15, { ...read20, sharedBy: 'me', audience: 'followers' }]).length, 2);

const searchSource = await readFile(new URL('../services/people-search.ts', import.meta.url), 'utf8');
const searchCode = ts.transpile(searchSource.replace(/^import .*\n/m, '').replace(/^export /gm, ''), { target: ts.ScriptTarget.ES2022 });
const person = (id, username, usernameSearch) => ({ id, data: () => ({ username, usernameSearch }) });
let legacyReads = 0;
const directory = runInNewContext(searchCode + '\n({ searchPeople, isUsernameTaken });', {
  collection: () => 'users', limit: count => ({ count }), where: (...predicate) => ({ predicate }), query: (...args) => args,
  getDocsFromServer: async args => {
    if (args[1].count === 100) {
      legacyReads++;
      return { docs: [person('legacy', 'RaNdom'), person('self', 'RaVEn'), person('else', 'Else')] };
    }
    return { docs: args[1].predicate[1] === '==' ? [] : [person('indexed', 'Ramen', 'ramen')] };
  },
});
const client = {};
assert.deepEqual(Array.from(await directory.searchPeople(client, 'demo', 'self', ' RA '), item => item.uid), ['indexed', 'legacy']);
assert.deepEqual(Array.from(await directory.searchPeople(client, 'demo', 'self', 'ra'), item => item.uid), ['indexed', 'legacy']);
assert.equal(await directory.isUsernameTaken(client, 'demo', 'RANDOM'), true);
assert.equal(await directory.isUsernameTaken(client, 'demo', 'RANDOM', 'legacy'), false);
assert.equal(legacyReads, 1, 'typing and duplicate checks reuse the bounded legacy lookup');
console.log('Case-insensitive people suggestions and legacy lookup cache passed.');

const tsSource = async name => ts.transpile(
  (await readFile(new URL(`../services/${name}.ts`, import.meta.url), 'utf8')).replace(/^import .*\n/gm, '').replace(/^export /gm, ''),
  { target: ts.ScriptTarget.ES2022 },
);
const fetched = [];
const mediaId = 'anilist:20';
const pathValue = path => {
  fetched.push(path);
  const [, uid, subcollection] = path.split('/users/');
  if (subcollection) assert.fail('Unexpected path');
  if (uid === 'me') return { followingIds: ['friend', 'blocked', 'one-way'] };
  if (uid === 'friend') return { username: 'Friend', followingIds: ['me'] };
  if (uid === 'one-way') return { username: 'One Way', followingIds: [] };
  if (uid === `blocked/publicLibrary/${mediaId}`) throw new Error('permission-denied');
  if (uid === `friend/publicLibrary/${mediaId}`) return { kitsuId: mediaId, status: 'watching', watchedEpisodes: 6, totalEpisodes: 13 };
  if (uid === `one-way/publicLibrary/${mediaId}`) return { kitsuId: mediaId, status: 'completed', score: 10 };
  assert.fail(path);
};
const detail = runInNewContext(await tsSource('profile') + await tsSource('media-following') + '\n({ loadMediaFollowing, followingRow, mediaFollowingId, activityTitle });', {
  followedIds: service.followedIds,
  doc: (_db, path) => path, collection: (_db, path) => path, query: (...args) => args, where: (...args) => args, limit: count => count,
  getDocFromServer: async path => ({ data: () => pathValue(path) }),
  getDocsFromServer: async ([, ...constraints]) => {
    assert.deepEqual(constraints.map(value => Array.isArray(value) ? [...value] : value), [
      ['userId', '==', 'friend'], ['sharedBy', '==', 'friend'], ['type', '==', 'micro_review'], ['animeKitsuId', '==', mediaId], 12,
    ]);
    return { docs: [{ data: () => ({ animeKitsuId: mediaId, context: 'reviewed 9/10', noteContent: 'Spoiler', spoiler: true }) }] };
  },
});
assert.equal(detail.mediaFollowingId({ provider: 'vndb', id: 20 }), 'v20');
assert.equal(detail.mediaFollowingId({ provider: 'anilist', id: 20 }), mediaId);
assert.equal(detail.mediaFollowingId({ id: 20 }), '20');
assert.equal(detail.mediaFollowingId({ id: 'invalid/path' }), '');
assert.equal(detail.activityTitle({ animeKitsuId: 'anilist:20', animeTitle: 'Anime' }).kitsuId, 'anilist:20');
assert.equal(detail.activityTitle({ animeKitsuId: 'v20', animeTitle: 'Visual novel' }).kitsuId, 'v20');
assert.equal(detail.activityTitle({ animeKitsuId: 20, mediaType: 'vn' }).kitsuId, 'v20');
assert.equal(detail.activityTitle({ animeKitsuId: '20' }).kitsuId, '20');
assert.equal(detail.activityTitle({ animeKitsuId: 'invalid/path', animeTitle: 'Invalid link' }), null);
assert.equal(detail.activityTitle({ animeTitle: 'Text only' }), null);
const controller = new AbortController();
const detailRows = await detail.loadMediaFollowing({}, 'demo', 'me', mediaId, controller.signal);
assert.deepEqual(Array.from(detailRows, row => row.uid), ['friend', 'one-way']);
assert.equal(detailRows[0].progress, 'Episode 6 of 13');
assert.equal(detailRows[0].review.spoiler, true);
assert.equal(detailRows[0].score, 9);
assert.ok(fetched.every(path => !path.includes('/animeList/') && !path.endsWith('/blocked')));
const vn = detail.followingRow('friend', 'Friend', { kitsuId: 'v20', status: 'reading', watchedEpisodes: 85, vnRoute: 'Secret' }, null, 'v20');
assert.equal(vn.status, 'Reading');
assert.equal(vn.progress, '85% read');
assert.ok(!JSON.stringify(vn).includes('Secret'));
controller.abort();
assert.equal((await detail.loadMediaFollowing({}, 'demo', 'me', mediaId, controller.signal)).length, 0);
console.log('Exact-title following rows, permission failures, spoiler reviews, and VN progress passed.');

const finish = progress('finish',1,112,{type:'status_change',context:'moved to completed'});
const ratingEvent = progress('score',1,114,{type:'rate',context:'rated 9.5/10'});
const finishedSession = service.groupProgressActivity([episodeOne,finish,ratingEvent]);
assert.equal(finishedSession.length,1);
assert.equal(finishedSession[0].context,'completed · rated 9.5/10');
assert.equal(finishedSession[0].id,'one');
assert.deepEqual(Array.from(finishedSession[0].sessionThreads,x=>x.id).sort(),['finish','score']);
for (const patch of [{userId:'different'},{animeKitsuId:'manga:20'},{audience:'followers'},
  {sharedBy:'me'},{timestamp:{seconds:713}},{noteContent:'A note'},{spoiler:true}]) {
  assert.equal(service.groupProgressActivity([finish,{...ratingEvent,...patch}]).length,2);
}
assert.equal(service.groupProgressActivity([ratingEvent,{...ratingEvent,id:'second'}]).length,2);

{
  const home = [];
  const base = listeners.length;
  const close = service.subscribeCommunityActivity({},'demo','me',['me','friend'],4,items=>home.push(items),assert.fail);
  const mine = listeners[base];
  const friend = listeners[base+1];
  friend.callback(profile(['me']));
  const stream = listeners.at(-1);
  for (const sub of [mine,stream]) assert.equal(sub.request.at(-1).count,6);
  const episode = n => ({id:'ep-'+(100-n),data:()=>({timestamp:{seconds:1000+n},type:'progress',userId:'friend',animeKitsuId:'9',context:'watched episode '+n+' of'})});
  const posts = Array.from({length:6},(_,i)=>snapshot('other-'+i,500-i,0));
  let pages=0;
  readHistory=async request=>{
    pages++;
    assert.equal(request.find(r=>r.after)?.after.id,episode(3).id);
    assert.equal(request.at(-1).count,12);
    return {docs:[episode(2),episode(1)]};
  };
  mine.callback(live(...posts));
  await new Promise(done=>setImmediate(done));
  assert.equal(pages,0,'four complete posts require no history');
  stream.callback(live(...[8,7,6,5,4,3].map(episode)));
  await new Promise(done=>setImmediate(done));
  assert.equal(home.at(-1)[0].context,'watched episodes 1–8 of');
  assert.equal(home.at(-1)[0].id,episode(1).id);
  assert.equal(home.at(-1).length,4);
  assert.equal(pages,1);
  friend.callback(profile([]));
  assert.equal(home.at(-1)[0].id,'other-0');
  let finish;
  readHistory=()=>new Promise(done=>{finish=done;});
  const next = listeners.at(-1);
  next.callback(live(...[8,7,6,5,4,3].map(episode)));
  await new Promise(done=>setImmediate(done));
  next.callback({metadata:{fromCache:true},docs:[]});
  finish({docs:[episode(2),episode(1)]});
  await new Promise(done=>setImmediate(done));
  assert.equal(home.at(-1)[0].id,'other-0','revoked activity stays cleared during backfill');
  close();
}
console.log('Bounded Home queries, progressive grouping and authorization changes passed.');

{
  const thread = [];
  const stopHome = service.subscribeCommunityActivity({},'demo','me',['me'],4,items=>thread.push(items),assert.fail);
  const day = 86400;
  const chapter = n=>({id:String(n),data:()=>({timestamp:{seconds:day*n},type:'progress',userId:'me',animeKitsuId:'manga:9',context:'read chapter '+n+' of'})});
  const posts = [snapshot('a',3,0),snapshot('b',2,0),snapshot('c',1,0)];
  const historyReads=[];
  readHistory=async request=>{
    const before=Number(request.find(c=>c.after)?.after.id);
    historyReads.push(before);
    return {docs:[...Array.from({length:before-1},(_,i)=>chapter(before-i-1)),...posts].slice(0,request.at(-1).count)};
  };
  listeners.at(-1).callback(live(...Array.from({length:6},(_,i)=>chapter(24-i))));
  await new Promise(done=>setImmediate(done));
  assert.deepEqual(historyReads,[19,7]);
  assert.equal(thread.at(-1)[0].context,'read chapters 1–24 of');
  assert.equal(thread.at(-1).length,4);
  stopHome();
}

// Notifications keep each comment addressable and group likes by post and distinct actor.
{
  const group = runInNewContext(await tsSource('follows')+'\ngroupReactions');
  const like = (name,activityId='A') => ({kind:'like',activityId,userId:name,username:name});
  const reply = id => ({...like('Kai'),kind:'comment',interactionId:id});
  const grouped = group([like('Ari'),reply('new'),like('Kai'),like('Ari'),like('Ren'),like('Kai','B'),reply('old'),{direction:'incoming'}]);
  assert.deepEqual(Array.from(grouped,n=>n.interactionId || n.label),['Ari, Kai and 1 other','new','Kai','old']);
  const gameActivity=runInNewContext(await tsSource('game-library')+'\ngameActivity');
  const done={status:'completed',playtimeMinutes:100};
  assert.equal(gameActivity(null,done).context,'completed');
  assert.equal(gameActivity({...done,status:'playing',playtimeMinutes:80},done).context,'completed');
  assert.equal(gameActivity(done,done),null);
}

// Simulate tab events, disabled categories, late callbacks and an account switch.
{
  const source = await readFile(new URL('../features/useFollowInbox.ts',import.meta.url),'utf8');
  let state,activeKey,receive,storage;
  const seen=new Map(), effects=[];
  const inbox=runInNewContext(ts.transpile(source.replace(/^import .*\n/gm,'').replace(/^export /gm,''),{target:ts.ScriptTarget.ES2022})+'\nuseFollowInbox',{
    useSocialPreferences:()=>({ready:true,value:{disabled:['like'],muted:[{id:'muted'}]}}),
    useState:()=>[state,v=>{state=typeof v==='function'?v(state):v;}],
    useEffect:fn=>effects.push(fn),
    subscribeFollowNotices:(_db,_app,uid,next)=>{activeKey=uid;receive=next;return ()=>{};},
    localStorage:{getItem:key=>seen.get(key),setItem:(key,v)=>seen.set(key,v)},
    window:{addEventListener:(_,fn)=>{storage=fn;},removeEventListener:()=>{storage=null;}},
  });
  const render=(uid,open=false)=>{effects.length=0;return inbox({},'demo',uid,open);};
  render('me');
  const stop=effects[0]();
  const old=receive;
  const notice={direction:'incoming',kind:'comment',timestamp:{seconds:4},userId:'friend'};
  receive([{...notice,kind:'like'},{...notice,userId:'muted'},notice]);
  assert.equal(render('me').notices.length,1);
  assert.ok(render('me').unread);
  storage({key:'anilog_follow_notices_seen_demo_other',newValue:'6000'});
  assert.ok(render('me').unread);
  storage({key:'anilog_follow_notices_seen_demo_me',newValue:'4000'});
  assert.equal(render('me').unread,false);
  receive([{...notice,timestamp:{seconds:7}}]);
  render('me',true);
  effects[1]();
  assert.equal(seen.get('anilog_follow_notices_seen_demo_me'),'7000');
  stop();
  assert.equal(storage,null);
  assert.equal(render('other').notices.length,0);
  const stopOther=effects[0]();
  old([notice]);
  assert.equal(activeKey,'other');
  assert.equal(render('other').notices.length,0);
  receive([notice]);
  assert.ok(render('other').unread);
  stopOther();
}

// One unavailable author must not advance the successful author's cursor on retry.
{
  const history=[], status=[], requests=[];
  const first=listeners.length;
  const close=service.subscribeCommunityActivity({},'demo','me',['A','B'],25,rows=>history.push(rows),assert.fail,value=>status.push(value));
  listeners[first].callback(profile([]));
  listeners[first+1].callback(profile([]));
  const page=(name,start)=>Array.from({length:25},(_,i)=>snapshot(name+String(i+start).padStart(3,'0'),500-start-i,0));
  listeners[first+2].callback(live(...page('A',0)));
  listeners[first+3].callback(live(...page('B',0)));
  let fail=true;
  readHistory=async request=>{
    const id=request.find(c=>c.after).after.id;
    requests.push(id);
    if (id.startsWith('B') && fail) throw new Error('offline');
    return {docs:page(id[0],25)};
  };
  await close.loadMore();
  if (status.at(-1)!=='error') await close.loadMore();
  assert.equal(status.at(-1),'error');
  fail=false;
  const before=requests.length;
  await close.loadMore();
  assert.deepEqual(requests.slice(before),['B024']);
  assert.equal(history.at(-1).length,new Set(history.at(-1).map(r=>r.id)).size);
  close();
}
console.log('Grouped notifications, cross-tab reads, account switches, completion and pagination retries passed.');

// Exercise the actual page callbacks without a network, credentials or persisted content.
{
  const viewSource=await readFile(new URL('../features/Pages.tsx',import.meta.url),'utf8');
  const ast=ts.createSourceFile('Pages.tsx',viewSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const body=name=>ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name).body.statements;
  const social=body('SocialPage');
  const evaluate=(expression,bindings)=>runInNewContext(ts.transpile('('+expression.getText(ast)+')',{target:ts.ScriptTarget.ES2022}),bindings);
  const initializer=name=>social.filter(ts.isVariableStatement).flatMap(n=>[...n.declarationList.declarations]).find(n=>n.name.getText(ast)===name).initializer;
  const visible=initializer('visibleFeed').arguments[0];
  const feed=['v10','manga:7','anilist:9','game:steam:123',''].map((animeKitsuId,i)=>({id:String(i),userId:'me',animeKitsuId}));
  feed[0].sessionThreads=[{id:'saved'}];
  feed[1].progressUpdates=[{id:'chapter'}];
  const settings={activityId:'',feed,filter:'All',medium:'all',userId:'me',activityTitle:detail.activityTitle,
    profileMediaType:runInNewContext(await tsSource('profile')+'\nprofileMediaType'),
    prefs:{value:{saved:[{id:'saved'},{id:'chapter'}]}}};
  for (const [index,medium] of ['vn','manga','anime','game'].entries()) {
    assert.deepEqual(evaluate(visible,{...settings,medium})(),[feed[index]]);
  }
  assert.deepEqual(evaluate(visible,{...settings,filter:'Saved'})(),feed.slice(0,2));
  assert.deepEqual(evaluate(visible,{...settings,filter:'Saved',medium:'manga'})(),[feed[1]]);
  assert.equal(evaluate(visible,{...settings,activityId:'2',focusedItem:feed[2],medium:'vn'})()[0],feed[2]);
  let position;
  evaluate(initializer('visitProfile'),{...settings,window:{scrollY:400},document:{getElementById:()=>({getBoundingClientRect:()=>({top:55})})},
    remember:point=>{position=point;},openUserProfile:()=>{}})({uid:'friend'},'1');
  assert.equal(position.top,55);
  assert.equal(position.y,400);
  assert.equal(position.uid,'me');
  assert.ok(!('feed' in position));

  const jump=body('SocialActions').find(node=>ts.isExpressionStatement(node)&&node.getText(ast).includes('if (!showComments || !loaded || !targetReply')).expression.arguments[0];
  let status,reads=0,older=[],focused=false;
  const row={id:'older',exists:()=>true,data:()=>({type:'comment'})};
  const context={showComments:true,loaded:true,targetReply:'older',jumped:{current:false},hasTarget:false,capped:true,
    db:{},interactionPath:'thread',doc:(_db,path,id)=>path+'/'+id,
    getDocFromServer:async path=>{reads++;assert.equal(path,'thread/older');return row;},
    setJumpStatus:value=>{status=value;},setOlderReplies:fn=>{older=fn(older);}};
  const flush=()=>new Promise(done=>setImmediate(done));
  evaluate(jump,{...context,capped:false})();
  assert.equal(status,'missing');
  assert.equal(reads,0);
  evaluate(jump,context)();
  await flush();
  assert.equal(older[0],row);
  assert.equal(reads,1);
  evaluate(jump,{...context,getDocFromServer:async()=>({exists:()=>false})})();
  await flush();
  assert.equal(status,'missing');
  evaluate(jump,{...context,getDocFromServer:async()=>{throw Error('offline');}})();
  await flush();
  assert.equal(status,'error');
  const cancel=evaluate(jump,context)();
  cancel();
  await flush();
  assert.equal(older.length,1);
  evaluate(jump,{...context,hasTarget:true,requestAnimationFrame:fn=>fn(),
    replyTarget:{current:{focus(){focused=true;},scrollIntoView({block}){assert.equal(block,'center');}}}})();
  assert.ok(focused);
  assert.equal(status,'');
}
console.log('Medium filters, saved threads, profile return coordinates and reply jumps passed.');
