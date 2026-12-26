import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const trackingSource = await readFile(new URL('../services/tracking.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(trackingSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { nextProgress, progressActivityContext, scoreSummary, importChanges, planImport, importPayload, resetBackup } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const profileSource = await readFile(new URL('../services/profile.ts', import.meta.url), 'utf8');
const profile = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(profileSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText).toString('base64')}`);
const pages = ts.createSourceFile('Pages.tsx', (await readFile(new URL('../features/AniListImportPanel.tsx', import.meta.url), 'utf8'))+'\n'+ await readFile(new URL('../features/Pages.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

// Execute the real handler bodies with a small in-memory Firestore boundary.
function handler(component, name, bindings) {
  bindings = { useCallback: callback => callback, pendingProgressRef: { current: new Set() }, setPendingProgress() {}, profileIsVn: profile.profileIsVn, ...bindings };
  const fn = pages.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === component);
  let initializer;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(pages) === name) initializer = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(fn);
  assert.ok(initializer, `${component}.${name} exists`);
  const js = ts.transpileModule(`const handler = ${initializer.getText(pages)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(...Object.keys(bindings), `${js}\nreturn handler;`)(...Object.values(bindings));
}

const normalize = title => title.toLowerCase().replace(/[^a-z0-9]/g, '');
const quiet = () => {};
const snapshot = (value, id = 'entry') => ({ id, ref: id, exists: () => value !== undefined, data: () => value });
const querySnapshot = entries => ({ docs: entries.map(([id, value]) => snapshot(value, id)), size: entries.length });

test('progress caps, completes once, keeps dates, and handles unknown episode totals', () => {
  const now = new Date(2026, 10, 16, 12).getTime();
  const next = nextProgress({ watchedEpisodes: 11, totalEpisodes: 12 }, now);
  assert.equal(next.progress, 12);
  assert.equal(next.changes.status, 'completed');
  assert.equal(next.changes.completedAt, '2026-11-16');
  assert.equal(nextProgress({ watchedEpisodes: 12, totalEpisodes: 12 }), null);
  assert.equal(nextProgress({ watchedEpisodes: 98, mediaType: 'vn', completedAt: '2020-01-01' }, now).changes.completedAt, '2020-01-01');
  assert.equal(nextProgress({ watchedEpisodes: 100, mediaType: 'vn' }), null);
  assert.equal(nextProgress({ watchedEpisodes: '3', totalEpisodes: 0 }).progress, 4);
  assert.equal(nextProgress({ watchedEpisodes: 11, episodeCount: 12 }).completed, true);
  assert.equal(nextProgress({ watchedEpisodes: 12, attributes: { episodeCount: 12 } }), null);
  assert.equal(nextProgress({ watchedEpisodes: Infinity, totalEpisodes: Infinity }).progress, 1);
});

const quickSource = await readFile(new URL('../services/quick-progress.ts', import.meta.url), 'utf8');
const quickCode = ts.transpileModule(quickSource.replace(/^import .+;$/gm, '').replace(/^export /gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const quickRoot = 'artifacts/app/public/data';
const quickEntry = `${quickRoot}/users/me/animeList/entry`;

function quickProgressFixture(entry) {
  const records = new Map(entry ? [[quickEntry, entry]] : []);
  let version = 0;
  let id = 0;
  const remove = Symbol('delete field');
  const fixture = { denyActivity: false, records, calls: 0 };
  const runTransaction = async (_db, callback) => {
    fixture.calls++;
    for (;;) {
      const readVersion = version;
      const reads = new Map(records);
      const writes = [];
      const result = await callback({
        get: async ref => snapshot(reads.get(ref.path)),
        set: (ref, value) => writes.push([ref.path, value]),
        update: (ref, changes) => {
          const updated = { ...reads.get(ref.path), ...changes };
          for (const key of Object.keys(updated)) if (updated[key] === remove) delete updated[key];
          writes.push([ref.path, updated]);
        },
        delete: ref => writes.push([ref.path, null]),
      });
      if (readVersion !== version) continue;
      if (fixture.denyActivity && writes.some(([path]) => path.includes('/activity/'))) throw new Error('Activity write rejected');
      for (const [path, value] of writes) {
        if (value) records.set(path, value);
        else records.delete(path);
      }
      if (writes.length) version++;
      return result;
    }
  };
  const bindings = {
    collection: (_db, path) => ({ path }),
    doc: (parent, path, key) => parent.path
      ? { path: `${parent.path}/${path ?? ++id}`, id: path ?? String(id) }
      : { path: `${path}/${key}`, id: key },
    runTransaction, serverTimestamp: () => 'server time', deleteField: () => remove,
    FOLLOWER_ACTIVITY_AUDIENCE: 'followers', recentActivityId: key => `recent-${key}`,
    profileMediaType: profile.profileMediaType, nextProgress, progressActivityContext,
  };
  fixture.saveQuickProgress = new Function(...Object.keys(bindings), `${quickCode}\nreturn saveQuickProgress;`)(...Object.values(bindings));
  fixture.save = (mediaId = '1') => fixture.saveQuickProgress({}, 'app', 'me', 'Me', 'entry', mediaId);
  fixture.entry = () => records.get(quickEntry);
  fixture.activities = () => [...records].filter(([path]) => path.includes('/activity/')).map(([, value]) => value);
  return fixture;
}

test('concurrent quick saves keep each increment and publish exactly one follower activity per save', async () => {
  const fixture = quickProgressFixture({ watchedEpisodes: 9, totalEpisodes: 12, title: 'Title', notes: 'private' });
  const [first, second] = await Promise.all([fixture.save(), fixture.save()]);
  assert.equal(first.progress, 10);
  assert.equal(second.progress, 11);
  assert.equal(await first.undo(), false);
  assert.equal(fixture.entry().watchedEpisodes, 11);
  assert.deepEqual(fixture.activities().map(item => item.context), ['watched episode 10 of', 'watched episode 11 of']);
  assert.ok(fixture.activities().every(item => item.audience === 'followers' && !('notes' in item)));
  assert.equal(await second.undo(), true);
  assert.equal(fixture.entry().watchedEpisodes, 10);
  assert.equal(fixture.entry().notes, 'private');
  assert.deepEqual(fixture.activities().map(item => item.context), ['watched episode 10 of']);
});

test('undo reverses completion, preserves legacy dates, and rejects newer edits', async () => {
  const fixture = quickProgressFixture({ watchedEpisodes: '98', completedAt: '2020-01-01', title: 'Novel' });
  const result = await fixture.save('v11');
  assert.equal(result.completed, true);
  assert.equal(fixture.entry().status, 'completed');
  assert.equal(fixture.activities()[0].context, 'completed');
  assert.equal(await result.undo(), true);
  assert.equal(fixture.entry().watchedEpisodes, '98');
  assert.equal(fixture.entry().completedAt, '2020-01-01');
  assert.equal('status' in fixture.entry(), false);
  assert.equal(fixture.activities().length, 0);

  const newer = await fixture.save('v11');
  fixture.records.set(quickEntry, { ...fixture.entry(), watchedEpisodes: 95 });
  assert.equal(await newer.undo(), false);
  assert.equal(fixture.entry().watchedEpisodes, 95);
  assert.equal(fixture.activities().length, 1);
});

test('an activity write rejection rolls back both quick progress and undo', async () => {
  const fixture = quickProgressFixture({ watchedEpisodes: 3, totalEpisodes: 4, status: 'watching' });
  fixture.denyActivity = true;
  await assert.rejects(fixture.save(), /rejected/);
  assert.equal(fixture.entry().watchedEpisodes, 3);
  assert.equal(fixture.activities().length, 0);

  fixture.denyActivity = false;
  const result = await fixture.save();
  fixture.denyActivity = true;
  await assert.rejects(result.undo(), /rejected/);
  assert.equal(fixture.entry().watchedEpisodes, 4);
  assert.equal(fixture.activities().length, 1);
  fixture.denyActivity = false;
  assert.equal(await result.undo(), true);
  assert.equal(fixture.entry().status, 'watching');
  assert.equal('completedAt' in fixture.entry(), false);
  assert.equal(fixture.activities().length, 0);
});

test('the Home handler blocks repeat taps while saving and offers undo after a successful retry', async () => {
  const fixture = quickProgressFixture({ watchedEpisodes: 3, totalEpisodes: 4, status: 'watching' });
  const pending = { current: new Set() };
  const toasts = [];
  const increment = handler('HomePage', 'handleQuickIncrement', {
    db: {}, userId: 'me', username: 'Me', appId: 'app', pendingProgressRef: pending,
    saveQuickProgress: fixture.saveQuickProgress, showToast: (...args) => toasts.push(args), console: { error: quiet },
  });
  fixture.denyActivity = true;
  await Promise.all([increment({ id: 'entry' }), increment({ id: 'entry' })]);
  assert.equal(fixture.calls, 1);
  assert.equal(pending.current.size, 0);
  assert.match(toasts[0][0], /try again/);
  fixture.denyActivity = false;
  await increment({ id: 'entry' });
  assert.equal(toasts[1][2].label, 'Undo');
  assert.equal(await toasts[1][2].run(), true);
  assert.equal(fixture.entry().watchedEpisodes, 3);
  assert.equal(fixture.activities().length, 0);
});

test('deleted quick-increment records are not recreated or logged', async () => {
  const fixture = quickProgressFixture();
  assert.equal(await fixture.save(), null);
  assert.equal(fixture.entry(), undefined);
  assert.equal(fixture.activities().length, 0);
});

test('ongoing manga logs a chapter and undo keeps it in Reading', async () => {
  const fixture = quickProgressFixture({ watchedEpisodes: 15, title: 'One Piece', kitsuId: 'manga:30013', status: 'watching', totalEpisodes: 0 });
  const result = await fixture.save();
  assert.equal(result.mediaType, 'manga');
  assert.equal(result.progress, 16);
  assert.equal(result.completed, false);
  assert.equal(fixture.activities()[0].context, 'read chapter 16 of');
  assert.equal(await result.undo(), true);
  assert.equal(fixture.entry().watchedEpisodes, 15);
  assert.equal(fixture.entry().status, 'watching');
});

test('a manga adaptation does not block importing the anime with the same title', () => {
  const [entry] = planImport([{ kitsuId: 'anilist:20', title: 'Naruto' }],
    [{ id: 'manga:30011', mediaType: 'manga', title: 'Naruto' }], false, normalize);
  assert.equal(entry.importable, true);
});

test('decimal scores use integer buckets and exact values for mean and median', () => {
  const result = scoreSummary([0.5, 8.5, 9.4, 10, 0, -1, 11, Infinity, NaN, 'bad'].map(score => ({ score })));
  assert.equal(result.ratedCount, 4);
  assert.equal(result.counts.reduce((a, b) => a + b), 4);
  assert.equal(result.counts[0], 1);
  assert.equal(result.counts[8], 2);
  assert.equal(result.counts[9], 1);
  assert.equal(result.meanScore, '7.1');
  assert.equal(result.medianScore, '8.9');
  assert.deepEqual(scoreSummary([]), { counts: Array(10).fill(0), ratedCount: 0, meanScore: '0.0', medianScore: '0.0', maxCount: 1 });
});

test('title-only conflicts stay skipped with overwrite; source IDs are deduplicated', () => {
  const existing = [{ kitsuId: '123', title: 'Same Title' }, { kitsuId: 'anilist:2', title: 'Other' }];
  const entries = [{ kitsuId: 'anilist:1', title: 'Same Title' }, { kitsuId: 'anilist:2', title: 'Other', score:8.5 }, { kitsuId: 'anilist:3', title: 'New' }, { kitsuId: 'anilist:3', title: 'New' }];
  const plan = planImport(entries, existing, true, normalize);
  assert.deepEqual(plan.map(item => item.importable), [false, true, true, false]);
  assert.equal(plan[0].reason, 'Skip title-only match');
  assert.equal(plan[1].reason, 'Update exact ID');
  assert.deepEqual(planImport(entries, existing, false, normalize).map(item => item.importable), [false, false, true, false]);
});

test('merging import payload preserves private notes and settings', () => {
  const existing = { notes: 'private journal', shareNoteActivity: false, personalTags: ['private'], favorite: true };
  const entry = { notes: 'public imported note', score: 8.5, watchedEpisodes: 4 };
  assert.deepEqual({ ...existing, ...importPayload(entry, existing) }, { ...existing, score: 8.5, watchedEpisodes: 4 });
  assert.equal(importPayload(entry).notes, 'public imported note');
  assert.equal(entry.notes, 'public imported note');
});

test('actual import handler replans from server and writes anime and manga only to the library', async () => {
  const writes = [];
  let imported;
  const manga = { kitsuId: 'manga:3', title: 'Same', mediaType: 'manga', watchedEpisodes: 24 };
  const entries = [{ kitsuId: 'anilist:1', title: 'Same' }, { kitsuId: 'anilist:2', title: 'Exact', notes: 'public', score: 9 }, manga];
  const existing = { title:'Exact', notes: 'private', shareNoteActivity: false, score: 4 };
  const run = handler('AniListImportPanel', 'importList', {
    progressRef:{current:false}, setProcessed:quiet, checkpoint:quiet, scope:'both', auth:{currentUser:{uid:'me'}},importChanges,
    importPlan:planImport(entries,[{id:'kitsu:1',title:'Same'},{id:'anilist:2',title:'Exact',...existing}],true,normalize),
    preview: { entries, user: { name: 'Source' } }, importing: false, importableEntries: entries,
    updateExisting: true, db: {}, userId: 'me', appId: 'app',
    setImporting: quiet, setError: quiet, setFreshList: quiet, setLastImport: quiet, setPreview: quiet, setAniListUsername: quiet,
    collection: quiet, doc: (_db, path, id) => ({ path, id }),
    getDocsFromServer: async () => querySnapshot([['kitsu:1', { title: 'Same' }], ['anilist:2', { title: 'Exact', ...existing }]]),
    runTransaction: async (_db, callback) => callback({ get: async ref => snapshot(ref.id === 'anilist:2' ? existing : undefined), set: (ref, payload) => writes.push({ ref, payload }) }),
    planImport, normalizeTitle: normalize, importPayload, onImported: result => { imported = result; }, showToast: quiet,
  });
  await run();
  assert.deepEqual(writes.map(({ ref }) => ref.id), ['anilist:2', 'manga:3']);
  assert.ok(writes.every(({ ref }) => ref.path === 'artifacts/app/public/data/users/me/animeList'));
  assert.equal(writes[0].payload.notes, undefined);
  assert.equal(imported[0].notes, 'private');
  assert.equal(imported[0].shareNoteActivity, false);
  assert.deepEqual(imported[1], { ...manga, id: 'manga:3' });
});

test('actual import handler protects an exact ID created after preview when overwrite is off', async () => {
  let writes = 0;
  let imported;
  const entries = [{ kitsuId: 'anilist:1', title: 'New' }];
  const run = handler('AniListImportPanel', 'importList', {
    progressRef:{current:false}, setProcessed:quiet, checkpoint:quiet, scope:'both', auth:{currentUser:{uid:'me'}},importChanges,
    importPlan:planImport(entries,[],false,normalize),
    preview: { entries, user: { name: 'Source' } }, importing: false, importableEntries: entries, updateExisting: false,
    db: {}, userId: 'me', appId: 'app', setImporting: quiet, setError: quiet, setFreshList: quiet, setLastImport: quiet, setPreview: quiet, setAniListUsername: quiet,
    collection: quiet, doc: () => ({ id: 'anilist:1' }), getDocsFromServer: async () => querySnapshot([]),
    runTransaction: async (_db, callback) => callback({ get: async () => snapshot({ notes: 'new private data' }), set: () => writes++ }),
    planImport, normalizeTitle: normalize, importPayload, onImported: result => { imported = result; }, showToast: quiet,
  });
  await run();
  assert.equal(writes, 0);
  assert.deepEqual(imported, []);
});

function resetBindings(downloadBackup) {
  const deleted = [];
  const events = [];
  const records = new Map([
    ['fresh', { notes: 'private', watchedEpisodes: 10 }],
    ['activity', { noteContent: 'note' }],
    ['game:steam:1902690', { mediaType: 'game', playtimeMinutes: 165 }],
  ]);
  const bindings = {
    confirmation: 'DELETE MY LIBRARY', confirmationPhrase: 'DELETE MY LIBRARY', isResetting: false, backupReady: true,
    db: {}, userId: 'me', username: 'Me', appId: 'app', myList: [{ title: 'stale' }],
    setIsResetting: quiet, setConfirmation: quiet, setIsOpen: quiet, onReset: quiet, showToast: quiet,
    doc: (_db, path) => path, collection: (_db, path) => path, query: ref => ref, where: quiet,
    gameLibraryQuery: () => 'games',
    getDocsFromServer: async path => path === 'games' ? querySnapshot([['game:steam:1902690', records.get('game:steam:1902690')]])
      : path.endsWith('animeList')
      ? querySnapshot([['fresh', { notes: 'private', watchedEpisodes: 10 }]])
      : path === 'interactions' ? querySnapshot([['reply', { text: 'reply' }]])
      : querySnapshot([['activity', { noteContent: 'note' }]]),
    downloadBackup: payload => { events.push('backup'); downloadBackup(payload); }, resetBackup,
    snapshotEqual: (left, right) => JSON.stringify(left.data()) === JSON.stringify(right.data()),
    runTransaction: async (_db, callback) => {
      const pendingDeletes = [];
      const result = await callback({
        get: async ref => snapshot(records.get(ref), ref),
        delete: ref => pendingDeletes.push(ref), update: () => assert.fail('Library reset must not mutate the profile'),
      });
      deleted.push(...pendingDeletes);
      if (pendingDeletes.length) events.push('delete');
      return result;
    }, console: { error: quiet },
  };
  return { bindings, deleted, events, records };
}

test('actual reset backs up fresh records, private fields, IDs and replies before deleting', async () => {
  let backup;
  const { bindings, deleted, events } = resetBindings(payload => { backup = payload; });
  await handler('LibraryResetPanel', 'resetLibrary', bindings)();
  assert.deepEqual(backup.animeList, [{ id: 'fresh', notes: 'private', watchedEpisodes: 10 }]);
  assert.deepEqual(Object.keys(backup).sort(), ['activity', 'animeList', 'exportedAt', 'games', 'username']);
  assert.equal(backup.activity[0].id, 'activity');
  assert.equal(backup.activity[0].interactions[0].text, 'reply');
  assert.deepEqual(backup.games, [{ id: 'game:steam:1902690', mediaType: 'game', playtimeMinutes: 165 }]);
  assert.deepEqual(deleted, ['fresh', 'game:steam:1902690', 'activity']);
  assert.deepEqual(events, ['backup', 'delete']);
});

test('reset never deletes after backup creation or fresh-read failure', async () => {
  const failedBackup = resetBindings(() => { throw new Error('Cannot create backup'); });
  await handler('LibraryResetPanel', 'resetLibrary', failedBackup.bindings)();
  assert.deepEqual(failedBackup.deleted, []);
  const failedRead = resetBindings(quiet);
  failedRead.bindings.getDocsFromServer = async () => { throw new Error('Offline'); };
  await handler('LibraryResetPanel', 'resetLibrary', failedRead.bindings)();
  assert.deepEqual(failedRead.deleted, []);
});

test('reset refuses to delete a record edited after its backup was taken', async () => {
  const state = resetBindings(() => { state.records.set('fresh', { notes: 'new private note', watchedEpisodes: 11 }); });
  await handler('LibraryResetPanel', 'resetLibrary', state.bindings)();
  assert.deepEqual(state.deleted, []);
  assert.deepEqual(state.events, ['backup']);
});

test('quick progress adds a start only on first progress and undo removes it',async()=>{
  const fixture=quickProgressFixture({watchedEpisodes:0,totalEpisodes:8,title:'New'});
  const result=await fixture.save();
  assert.match(fixture.entry().startedAt,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(await result.undo(),true);
  assert.equal(fixture.entry().startedAt,undefined);
  assert.equal(nextProgress({watchedEpisodes:3,totalEpisodes:4}).changes.startedAt,undefined);
  assert.equal(nextProgress({watchedEpisodes:0,startedAt:'2020-02-01'}).changes.startedAt,undefined);
});

test('last episode, chapter and VN increment publish just one completion, reversible with Undo', async () => {
  for (const [id, watchedEpisodes, totalEpisodes] of [['anilist:45',11,12],['manga:45',11,12],['v45',95,0]]) {
    const fixture = quickProgressFixture({ status:'watching', watchedEpisodes, totalEpisodes });
    const saved = await fixture.save(id);
    assert.equal(fixture.entry().status, 'completed');
    assert.deepEqual(fixture.activities().map(e=>[e.type,e.context,e.audience]), [['status_change','completed','followers']]);
    assert.equal(await saved.undo(), true);
    assert.equal(fixture.entry().watchedEpisodes, watchedEpisodes);
    assert.equal(fixture.activities().length, 0);
  }
});

test('reimports preserve artwork, missing dates and notes while updating progress', () => {
  const previous = { imageUrl:'custom.jpg', completedAt:'2025-12-31', notes:'private', updatedAt:55 };
  const incoming = { imageUrl:'default.jpg', completedAt:null, notes:'source', watchedEpisodes:7, updatedAt:45 };
  assert.deepEqual({...previous,...importPayload(incoming,previous)}, {...previous,watchedEpisodes:7,updatedAt:56});
  assert.equal(importPayload(incoming).imageUrl,'default.jpg');
});

test('bulk completion respects local dates and known totals, Undo is atomic and rejects later edits', async () => {
  const bulk = await readFile(new URL('../services/bulk-library.ts', import.meta.url),'utf8');
  const code = ts.transpile(bulk.replace(/^import .*$/gm,'').replace(/^export /gm,''), {target:ts.ScriptTarget.ES2022});
  const rows = new Map([['1',{watchedEpisodes:2,totalEpisodes:12}],['manga:1',{watchedEpisodes:5}],['v1',{watchedEpisodes:20}]]);
  const erase = Symbol();
  const tx = {
    get: ref => snapshot(rows.get(ref.id)),
    update: (ref,patch) => rows.set(ref.id,Object.fromEntries(Object.entries({...rows.get(ref.id),...patch}).filter(([,v])=>v!==erase))),
  };
  const module = await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
  const {bulkPatch,updateSelection} = new Function('trackingDay','progressLimit','runTransaction','doc','deleteField','isGameId',code+';return {bulkPatch,updateSelection}')(
    module.trackingDay,module.progressLimit,(_,cb)=>cb(tx),(_db,_path,id)=>({id}),()=>erase,profile.isGameId);
  for (const hour of [0,23]) {
    const date = new Date(2026,11,31,hour,30);
    assert.equal(bulkPatch('completed',false,{},date).completedAt,'2026-12-31');
    assert.equal(nextProgress({totalEpisodes:1},+date).changes.completedAt,'2026-12-31');
  }
  const complete = () => updateSelection({},'app','owner',[...rows].map(([id,r])=>({id,updatedAt:r.updatedAt})),'completed');
  const undo = await complete();
  const progress = () => [...rows.values()].map(r=>r.watchedEpisodes);
  assert.deepEqual(progress(),[12,5,100]);
  assert.equal(await undo(),true);
  assert.deepEqual(progress(),[2,5,20]);
  const stale = await complete();
  rows.get('1').updatedAt++;
  assert.equal(await stale(),false);
  assert.deepEqual(progress(),[12,5,100]);
});

test('AniList retry skips confirmed rows and preserves local artwork even when source dates change',()=>{
  const entry={title:'Example',kitsuId:'anilist:50',score:8.5,imageUrl:'default',updatedAt:100,notes:'external'};
  const old={...entry,id:entry.kitsuId,imageUrl:'chosen',updatedAt:110,notes:'private'};
  const [row]=planImport([entry],[old],true,normalize);
  assert.equal(row.reason,'Unchanged');
  assert.equal(row.importable,false);
  assert.deepEqual(importChanges({...entry,score:7},old),[{key:'score',before:8.5,after:7}]);
  assert.equal(planImport([entry],[{id:'kitsu:44',anilistId:50,title:'Japanese title'}],true,normalize)[0].importable,false);
});

test('AniList import stops when the exact reviewed values changed, including during a transaction',async()=>{
  const entries=[{kitsuId:'anilist:50',score:9,title:'Local'}];
  for(const stale of ['before','during']) {
    let writes=0,message='',reads=0;
    const old={title:'Local',score:7};
    const run=handler('AniListImportPanel','importList',{
      progressRef:{current:false},setProcessed:quiet,checkpoint:quiet,scope:'anime',auth:{currentUser:{uid:'me'}},importChanges,
      importPlan:planImport(entries,[{id:'anilist:50',...old}],true,normalize),preview:{entries,user:{name:'Test'}},
      importing:false,importableEntries:entries,updateExisting:true,db:{},appId:'a',userId:'me',setImporting:quiet,
      setError:s=>{message=s;},setFreshList:quiet,setLastImport:quiet,setPreview:quiet,collection:quiet,doc:()=>({id:'anilist:50'}),
      getDocsFromServer:async()=>querySnapshot([['anilist:50',{...old,score:stale==='before'?6:7}]]),
      runTransaction:async (_db,fn)=>fn({get:async()=>{reads++;return snapshot({...old,score:6});},set:()=>writes++}),
      planImport,normalizeTitle:normalize,importPayload,onImported:quiet,showToast:quiet,
    });
    await run();
    assert.equal(writes,0);
    assert.equal(reads,stale==='before'?0:1);
    assert.match(message,/changed|paused/);
  }
});

test('pause or session switch blocks an in-flight AniList write and leaves the recovery checkpoint',async()=>{
  for(const action of ['pause','switch']) {
    const auth={currentUser:{uid:'me'}}, progressRef={current:false};
    const entries=[{kitsuId:'anilist:7',title:'Saved'}];
    let writes=0,pending,notice;
    const run=handler('AniListImportPanel','importList',{
      auth,progressRef,scope:'anime',importChanges,importPlan:planImport(entries,[],false,normalize),
      preview:{entries,user:{name:'Account'}},importing:false,importableEntries:entries,updateExisting:false,
      db:{},appId:'a',userId:'me',setImporting:quiet,setProcessed:quiet,checkpoint:v=>{pending=v;},
      setError:v=>{notice=v;},setFreshList:quiet,setLastImport:quiet,setPreview:quiet,collection:quiet,doc:()=>({id:'anilist:7'}),
      getDocsFromServer:async()=>querySnapshot([]),runTransaction:async (_db,fn)=>fn({get:async()=>{
        if(action==='pause') progressRef.current=false;
        else auth.currentUser={uid:'other'};
        return snapshot(undefined);
      },set:()=>writes++}),planImport,normalizeTitle:normalize,importPayload,onImported:quiet,showToast:quiet,
    });
    await run();
    assert.equal(writes,0);
    assert.match(notice,/paused/);
    assert.deepEqual(pending,{name:'Account',scope:'anime',count:0,updateExisting:false});
  }
});
