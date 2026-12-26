import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
const source = await readFile(new URL('../services/profile.ts', import.meta.url), 'utf8');
const helpers = await import(`data:text/javascript;base64,${Buffer.from(compile(source)).toString('base64')}`);
const { profileEntry, profileLibrary, profileMediaId, profileProgress } = helpers;
const pagesSource = await readFile(new URL('../features/Pages.tsx', import.meta.url), 'utf8');
const pages = ts.createSourceFile('Pages.tsx', pagesSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = pages.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'UserProfilePage');
const effects = component.body.statements.filter(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && node.expression.expression.getText(pages) === 'useEffect');
function evaluate(node, bindings) {
  return new Function(...Object.keys(bindings), `${compile(`const value = ${node.getText(pages)};`)}\nreturn value;`)(...Object.values(bindings));
}
function handler(name, bindings) {
  let found;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(pages) === name) found = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(component);
  assert.ok(found, name);
  return evaluate(found, bindings);
}
const entries = [
  { id: '1', title: 'Anime A', status: 'watching', updatedAt: 10, score: 7 },
  { id: 'v1', title: '\u591c\u7a7a', status: 'reading', updatedAt: { seconds: 2 }, score: 9 },
  { id: '2', title: 'Anime B', status: 'planning', updatedAt: '2020-01-01' },
  { id: 'v2', title: 'Novel B', status: 'on_hold' },
  { id: '3', title: 'Anime C', status: 'completed' },
  { id: 'v3', title: 'Novel C', status: 'dropped' },
].map(profileEntry);

test('public tiles only add a fallback when the shared card has no progress caption', () => {
  let fallback;
  const visit = node => {
    if (ts.isConditionalExpression(node) && node.condition.getText(pages) === 'profileIsVn(a)' && node.whenFalse.getText(pages).includes('totalEpisodes')) fallback = node;
    ts.forEachChild(node, visit);
  };
  visit(component);
  assert.ok(fallback);
  const check = a => evaluate(fallback, { a, ...helpers });
  assert.equal(check({ totalEpisodes: 12, watchedEpisodes: 3 }), false);
  assert.equal(check({ id: 'v1', watchedEpisodes: 5 }), false);
  assert.equal(check({ id: 'v1', watchedEpisodes: 0 }), true);
  assert.equal(check({ watchedEpisodes: 4 }), true);
});

test('all media and statuses include legacy planning, on_hold, reading and VN ID fallback', () => {
  assert.deepEqual(profileLibrary(entries).counts, { all: 6, watching: 2, completed: 1, planned: 1, paused: 1, dropped: 1 });
  assert.equal(entries[1].mediaType, 'vn');
  assert.equal(entries[1].kitsuId, 'v1');
  assert.equal(profileMediaId({ vnId: 'v42', id: 'document' }), 'v42');
  assert.equal(profileLibrary(entries, 'anime').items.length, 3);
  assert.equal(profileLibrary(entries, 'vn', 'watching').items[0].id, 'v1');
  assert.equal(profileLibrary(entries, 'all', 'paused').items[0].id, 'v2');
});

test('Unicode search preserves non-Latin differences and handles canonical/full-width titles', () => {
  assert.equal(profileLibrary(entries, 'all', 'all', '\u591c').items[0].id, 'v1');
  assert.equal(profileLibrary(entries, 'all', 'all', '\u661f').items.length, 0);
  assert.equal(profileLibrary(entries, 'all', 'all', '\uff21\uff2e\uff29\uff2d\uff25- A').items[0].id, '1');
  assert.equal(profileLibrary([{ canonicalTitle: 'Test title' }], 'all', 'all', 'test').items.length, 1);
  assert.equal(profileLibrary(entries, 'anime', 'completed', 'Anime').counts.watching, 1);
});

test('sorts timestamp shapes, title and score without mutating saved entries', () => {
  const original = [...entries];
  assert.equal(profileLibrary(entries).items[0].id, '2');
  assert.equal(profileLibrary(entries, 'all', 'all', '', 'score').items[0].id, 'v1');
  assert.equal(profileLibrary(entries, 'all', 'all', '', 'title').items[0].title, 'Anime A');
  assert.deepEqual(entries, original);
});

test('progress covers unknown totals, zero, VN percent and bounds', () => {
  assert.equal(profileProgress({ id: 'v1', watchedEpisodes: 120 }), '100% read');
  assert.equal(profileProgress({ watchedEpisodes: 4, totalEpisodes: 12 }), '4 / 12 eps');
  assert.equal(profileProgress({ watchedEpisodes: -2 }), '0 / ? eps');
  assert.equal(profileProgress({ id: 'v1' }), '0% read');
});

const snapshot = data => ({ exists: () => data !== undefined, data: () => data });
const flush = () => new Promise(resolve => setImmediate(resolve));
function boundary(overrides = {}) {
  const state = {};
  const reads = [];
  const bindings = {
    useLibraryBatch:()=>({limit:48}), MoreTitles:()=>null, useGameLogs: () => ({ entries: [] }),
    combinedLibrary: overrides.list || [],
    ...helpers, followedIds: list => list.map(friend => friend.uid || friend), db: {}, appId: 'test', targetUid: 'friend', targetUsername: 'Friend', currentUserId: 'me', readOnly: false, visitorPreview: false, visitor: true,
    tab: 'overview', loading: false, libraryPrivate: false, loadError: '', friendBusy: false, isFriend: false,
    doc: (_db, path) => path, collection: (_db, path) => path, query: path => path, where: () => {}, orderBy: () => {}, limit: () => {},
    getDoc: async path => { reads.push(path); return snapshot({ libraryPublic: true }); },
    getDocs: async path => { reads.push(path); if (path.endsWith('/activity')) throw new Error('Missing composite index'); return { docs: [{ id: 'v1', data: () => ({ title: 'Saved', status: 'reading' }) }] }; },
    onSnapshot: (path, _options, receive, fail) => {
      const load = path.endsWith('/publicLibrary')
        ? overrides.getDocsFromServer ?? overrides.getDocs ?? bindings.getDocs
        : overrides.getDoc ?? bindings.getDoc;
      load(path).then(value=>receive({...value,metadata:{fromCache:false,hasPendingWrites:false}}),fail);
      return () => {};
    },
    console: { error() {} }, showToast() {},
  };
  for (const match of component.getText(pages).matchAll(/\b(set[A-Z]\w*)\(/g)) {
    if (match[1] !== 'setPage') bindings[match[1]] = value => { state[match[1]] = value; };
  }
  return { state, reads, bindings: {
    ...bindings, targetLibraryPublic: true,
    getLibraryVisibility: profile => profile?.libraryVisibility ?? (profile?.libraryPublic === true ? 'public' : profile?.libraryPublic === false ? 'private' : 'friends'),
    getDocFromServer: overrides.getDoc ?? bindings.getDoc,
    getDocsFromServer: overrides.getDocs ?? bindings.getDocs,
    ...overrides,
  } };
}

test('visitor overview never requests private activity or the viewer library', async () => {
  const { state, reads, bindings } = boundary();
  evaluate(effects[0].expression.arguments[0], bindings)();
  await flush();
  assert.equal(state.setLoading, false);
  assert.equal(state.setList[0].kitsuId, 'v1');
  assert.equal(reads.some(path => path.endsWith('/activity')), false);
  assert.equal(reads.some(path => path.endsWith('/me/animeList')), false);
});

test('comparison joins verified provider aliases without folding seasons, adaptations, or duplicate scores together', () => {
  const me = [
    { id: '11', title: 'Naruto', anilistId: 20, score: '8.5', updatedAt: 5 },
    { id: 'anilist:20', title: 'Naruto', score: 5, updatedAt: 1 },
    { id: 'kitsu:1555', title: 'Naruto: Shippuden', score: 9 },
    { id: 'v2002', title: 'STEINS;GATE', score: 0 },
    { id: 'anilist:500', title: 'Same name', score: 10 },
  ].map(profileEntry);
  const friend = [
    { id: 'anilist:20', title: 'Naruto', score: 8 },
    { id: 'anilist:1735', title: 'Naruto: Shippuden', score: 7 },
    { id: 'vndb:v2002', title: 'STEINS;GATE', score: 9 },
    { id: 'manga:20', title: 'Naruto', score: 10 },
    { id: 'anilist:501', title: 'Same name', score: 10 },
  ].map(profileEntry);
  const catalogue = { 'anilist:1735': { key: 'anilist:1735', type: 'ANIME', aliases: ['kitsu:1555'] } };
  const result = helpers.compareProfileLibraries(me, friend, catalogue);
  assert.equal(result.titles.length, 3);
  assert.equal(result.ratedTogether, 2);
  assert.equal(result.meanGap, 1.25);
  assert.equal(result.titles[0].mine.kitsuId, '11', 'the newest duplicate supplies the score and edit target');
  assert.equal(result.titles[0].myScore, 8.5);
  assert.equal(result.titles[2].gap, null);
  assert.equal(helpers.compareProfileLibraries([{ id: 'anilist:1', score: 11 }].map(profileEntry), [{ id: 'anilist:1', score: 7 }].map(profileEntry)).meanGap, null);
});

test('private profile never requests library, guests never request own profile or comparison', async () => {
  const privateState = boundary({ getDoc: async () => snapshot({ libraryPublic: false }) });
  evaluate(effects[0].expression.arguments[0], privateState.bindings)();
  await flush();
  assert.equal(privateState.state.setLibraryPrivate, true);
  assert.equal(privateState.reads.some(path => path.endsWith('/animeList')), false);
  const guest = boundary({ readOnly: true, tab: 'compare' });
  evaluate(effects[0].expression.arguments[0], guest.bindings)();
  assert.equal(handler('canCompare',guest.bindings),false);
  await handler('handleFriendAction', guest.bindings)();
  await flush();
  assert.equal(guest.reads.some(path => path.includes('/me')), false);
});

test('friends-only library relies on server authorization and never loads for guests', async () => {
  const profile = async () => snapshot({ libraryVisibility: 'friends' });
  const allowed = boundary({ getDoc: profile });
  evaluate(effects[0].expression.arguments[0], allowed.bindings)(); await flush();
  assert.equal(allowed.state.setList[0].kitsuId, 'v1');
  const denied = boundary({ getDoc: profile, getDocsFromServer: async () => { throw { code: 'permission-denied' }; } });
  evaluate(effects[0].expression.arguments[0], denied.bindings)(); await flush();
  assert.equal(denied.state.setLibraryPrivate, true);
  const guest = boundary({ getDoc: profile, readOnly: true });
  evaluate(effects[0].expression.arguments[0], guest.bindings)(); await flush();
  assert.equal(guest.state.setLibraryPrivate, true);
  assert.equal(guest.reads.some(path => path.endsWith('/publicLibrary')), false);
});

test('comparison reuses the owner snapshot only when requested; canceled target fetch cannot repopulate state', async () => {
  const compare = boundary({ tab:'compare', ownerLibrary:entries, useMemo:fn=>fn() });
  assert.equal(handler('myList',{...compare.bindings,compareOpen:false}),null);
  assert.equal(handler('myList',{...compare.bindings,compareOpen:true})[0].kitsuId,'1');
  evaluate(effects[0].expression.arguments[0],compare.bindings)();
  await flush();
  assert.ok(compare.reads.some(path => path.endsWith('/friend/publicLibrary')));
  assert.ok(!compare.reads.some(path => path.endsWith('/animeList')));
  const owner = boundary({ visitor:false, targetUid:'me', ownerLibrary:entries, useMemo:fn=>fn(), previewFiller:null, libraryEntries:[] });
  evaluate(effects[0].expression.arguments[0],owner.bindings)();
  await flush();
  assert.equal(handler('list',owner.bindings)[0].kitsuId,'1');
  assert.ok(!owner.reads.some(path => /\/(animeList|publicLibrary)$/.test(path)));
  let resolve;
  const stale = boundary({ getDoc: () => new Promise(done => { resolve = done; }), readOnly: true });
  const cleanup = evaluate(effects[0].expression.arguments[0], stale.bindings)();
  evaluate(effects[1].expression.arguments[0], stale.bindings)();
  cleanup();
  resolve(snapshot({}));
  await flush();
  assert.deepEqual(stale.state.setList, []);
  assert.equal(stale.state.setSelectedAnimeData, null);
  assert.equal(stale.state.setStatus, 'all');
  assert.equal(stale.state.setSearchQuery, '');
  for (const effect of effects) assert.equal(effect.expression.arguments[1].getText(pages).includes('targetUser,'), false);
});

test('game comparison uses catalogue IDs and shows actual playtime and half-point scores', () => {
  const game = { id: 'game:steam:1902690', title: 'Fate/Samurai Remnant', status: 'playing', score: 8.5, playtimeMinutes: 95 };
  const theirs = { ...game, status: 'replaying', score: 9, playtimeMinutes: 240 };
  const custom = { ...game, id: 'game:custom:00000000-0000-0000-0000-000000000000' };
  assert.equal(profileProgress(game), '1h 35m played');
  assert.equal(profileLibrary([game, theirs], 'game', 'watching').items.length, 2);
  const results = helpers.compareProfileLibraries([profileEntry(game), profileEntry(custom)], [profileEntry(theirs), profileEntry(custom)]);
  assert.equal(results.titles.length, 1);
  assert.equal(results.meanGap, 0.5);
});

test('saved selection opens synchronously with target ownership; catalogue-only entries uses immediate fallback', () => {
  const saved = { id: 'v1', kitsuId: 'v1', title: 'Saved title', score: 8 };
  const state = boundary({ list: [saved] });
  const open = handler('openEntry', state.bindings);
  open({ id: 'v1', title: 'Override' });
  assert.equal(state.state.setSelectedAnimeData, saved);
  assert.equal(state.state.setSelectedOwnerId, 'friend');
  open({ id: 'v2', image: 'cover', title: 'Fallback' });
  assert.equal(state.state.setSelectedAnimeData.imageUrl, 'cover');
  assert.equal(state.state.setSelectedAnimeData.mediaType, 'vn');
  handler('openLibrary', state.bindings)('vn', 'watching');
  assert.equal(state.state.setTab, 'library');
  assert.equal(state.state.setStatus, 'watching');
  assert.equal(state.state.setMediaFilter, 'vn');
});

test('profile unfollow delegates to the same action as the notification inbox', async () => {
  const actions = [];
  const state = boundary({
    isFriend: true,
    setFollowing: async (_db, _appId, actor, peer, following) => { actions.push([actor, peer.uid, following]); return following; },
  });
  await handler('handleFriendAction', state.bindings)();
  assert.deepEqual(actions, [['me', 'friend', false]]);
  assert.equal(state.state.setIsFriend, false);
});

test('saved provider IDs and catalogue-only entries fallbacks keep the unified hydration routing', () => {
  for (const [entry, id] of [
    [{ id: '123', title: 'Kitsu saved' }, '123'],
    [{ id: '123', provider: 'anilist', title: 'AniList saved' }, 'anilist:123'],
    [{ id: '123', mediaType: 'vn', title: 'VN saved' }, 'v123'],
    [{ vnId: 42, id: 'document', title: 'VN legacy' }, 'v42'],
    [{ kitsuId: 'anilist:123', title: 'Namespaced' }, 'anilist:123'],
    [{ attributes: { id: '123', canonicalTitle: 'Kitsu attributes' } }, '123'],
  ]) {
    const normalized = profileEntry(entry);
    assert.equal(normalized.kitsuId, id);
    assert.ok(normalized.canonicalTitle);
    assert.equal(normalized.mediaType === 'vn', id.startsWith('v'));
    const state = boundary({ list: [normalized] });
    handler('openEntry', state.bindings)(entry);
    assert.equal(state.state.setSelectedAnimeData, normalized);
    assert.equal(state.state.setSelectedOwnerId, 'friend');
  }
});

test('actual modal hydration accepts immediate saved data for all three providers', async () => {
  const modal = pages.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'AnimeDetailsModal');
  const hydrationEffect = modal.body.statements.find(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && node.expression.expression.getText(pages) === 'useEffect' && node.expression.arguments[0].getText(pages).includes('fetchMediaDetails(publicId)'));
  assert.ok(hydrationEffect, 'modal must hydrate immediate entries independently');
  for (const entry of [{ id: '123', title: 'Kitsu' }, { id: '123', provider: 'anilist', title: 'AniList' }, { id: '123', mediaType: 'vn', title: 'VN' }]) {
    const saved = profileEntry(entry);
    let receivedId;
    let hydrated;
    const metadata = { attributes: { synopsis: 'Hydrated public metadata' } };
    evaluate(hydrationEffect.expression.arguments[0], {
      kitsuId: saved.kitsuId, preloaded: false, isManga: false,
      isAniList: saved.provider === 'anilist', isVn: saved.mediaType === 'vn',
      setHydratedMedia: value => { hydrated = value; }, setDetailsError() {},
      fetchMediaDetails: async id => { receivedId = id; return metadata; },
    })();
    await flush();
    assert.equal(receivedId, saved.kitsuId);
    assert.equal(hydrated, metadata);
    assert.equal(saved.title, entry.title);
  }
});

test('viewer changes hide stale profile data before another privacy lookup resolves', () => {
  const guard = component.body.statements.find(node => ts.isIfStatement(node) && node.expression.getText(pages).includes('loadedTarget?.targetUid'));
  assert.ok(guard);
  const hidden = bindings => evaluate(guard.expression, bindings);
  const current = { targetUid: 'friend', currentUserId: 'owner', readOnly: false, visitorPreview: false };
  assert.equal(hidden({ ...current, loadedTarget: current }), false);
  assert.equal(hidden({ ...current, currentUserId: 'guest', loadedTarget: current }), true);
  assert.equal(hidden({ ...current, readOnly: true, loadedTarget: current }), true);
  assert.equal(hidden({ ...current, targetUid: 'next', loadedTarget: current }), true);
  assert.equal(hidden({ ...current, visitorPreview: true, loadedTarget: current }), true);
});
test('visitor preview never loads owner-only library documents, even for its owner', async () => {
  const preview = boundary({ targetUid: 'me', visitorPreview: true, visitor: true });
  evaluate(effects[0].expression.arguments[0], preview.bindings)(); await flush();
  assert.ok(preview.reads.some(path => path.endsWith('/me/publicLibrary')));
  assert.equal(preview.reads.some(path => path.endsWith('/animeList')), false);
  const hidden = boundary({ targetUid: 'me', visitorPreview: true, visitor: true, getDoc: async () => snapshot({ libraryPublic: false }) });
  evaluate(effects[0].expression.arguments[0], hidden.bindings)(); await flush();
  assert.equal(hidden.state.setLibraryPrivate, true);
  assert.equal(hidden.reads.some(path => path.endsWith('/publicLibrary') || path.endsWith('/animeList')), false);
});

test('recommendations require a visible, unmatched high score and keep adaptations separate',()=>{
  const mine=[{id:'7',anilistId:20,title:'Existing',score:0}].map(profileEntry);
  const theirs=[{id:'anilist:20',score:10},{id:'manga:20',score:8.5},{id:'v30',score:7.5},
    {id:'v31',score:10,hiddenFromStats:true},{id:'v32',score:11},{id:'game:steam:410',score:9}].map(profileEntry);
  const result=helpers.compareProfileLibraries(mine,theirs);
  assert.deepEqual(result.picks.map(e=>e.id),['game:steam:410','manga:20']);
  assert.equal(result.titles.length,1);
  assert.equal(result.meanGap,null);
});

test('live visitor library rejects cached updates and clears rows on revocation', () => {
  const streams = [];
  const {state, bindings} = boundary({readOnly:true, onSnapshot:(path, _options, next, fail) => {
    const sub = {path, next, fail, closed:false};
    streams.push(sub);
    return () => { sub.closed = true; };
  }});
  const stop = evaluate(effects[0].expression.arguments[0], bindings)();
  const profile = (libraryVisibility, fromCache=false) =>
    streams[0].next({...snapshot({libraryVisibility}), metadata:{fromCache}});
  const rows = (score, fromCache=false) => ({
    metadata:{fromCache}, docs:[{id:'v1', data:()=>({title:'Book',score})}], docChanges:()=>[{type:'modified',doc:{id:'v1',data:()=>({title:'Book',score})}}],
  });
  profile('public', true);
  assert.equal(streams.length, 1);
  profile('public');
  profile('public');
  assert.equal(streams.length, 2);
  const first = streams[1];
  first.next(rows(6,true));
  assert.deepEqual(state.setList, []);
  first.next(rows(6));
  let decoded = 0;
  const docs = Array.from({length:1000}, (_,i)=>({id:'v'+i, data:()=>{decoded++;return {title:'Book '+i,score:6};}}));
  first.next({metadata:{fromCache:true},docs});
  first.next({metadata:{}, docs, docChanges:()=>[]});
  assert.equal(decoded,1000);
  const unchanged = state.setList[2];
  docs[1]={id:'v1',data:()=>{decoded++;return {title:'Book',score:9};}};
  const removed=docs.pop();
  first.next({metadata:{},docs,docChanges:()=>[{type:'modified',doc:docs[1]},{type:'removed',doc:removed}]});
  assert.equal(decoded,1001);
  assert.equal(state.setList.length,999);
  assert.equal(state.setList[2],unchanged);
  assert.equal(state.setList[1].score,9);
  first.next(rows(9,true));
  first.next(rows(9));
  assert.equal(state.setList[0].score, 9);
  profile('private');
  assert.ok(first.closed);
  first.next(rows(4));
  assert.equal(state.setLibraryPrivate, true);
  assert.deepEqual(state.setList, []);
  profile('public');
  streams[2].next(rows(7));
  streams[2].fail({code:'permission-denied'});
  assert.deepEqual(state.setList, []);
  stop();
  assert.ok(streams.every(s=>s.closed));
});

test('compatibility waits for three pairs and grows more responsive with evidence',()=>{
  assert.equal(helpers.scoreAgreement(null,0),null);
  assert.equal(helpers.scoreAgreement(0,2),null);
  assert.equal(helpers.scoreAgreement(0,5),75);
  assert.ok(helpers.scoreAgreement(0,100)>helpers.scoreAgreement(0,5));
  assert.ok(helpers.scoreAgreement(9,100)<helpers.scoreAgreement(9,5));
  assert.equal(helpers.scoreAgreement(5,20),50);
});
