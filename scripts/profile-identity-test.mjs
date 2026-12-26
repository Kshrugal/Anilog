import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { Check } from 'lucide-react';

const compile = text => ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
const url = text => `data:text/javascript;base64,${Buffer.from(compile(text)).toString('base64')}`;
const service = name => readFile(new URL(`../services/${name}.ts`, import.meta.url), 'utf8');
const [fillerSource, profileSource, identitySource] = await Promise.all(['anime-filler', 'profile', 'profile-identity'].map(service));
const identity = await import(url(identitySource.replace("from './anime-filler'", `from '${url(fillerSource)}'`).replace("from './profile'", `from '${url(profileSource)}'`)));
const favorite = { id: 'anilist:20', title: 'Naruto', source: 'anilist', kind: 'anime', imageUrl: 'https://s4.anilist.co/example.jpg' };
test('combined favorite media preserves both catalogues and respects hidden modules', () => {
  const value = identity.defaultIdentity(); value.mediaLayout = 'combined';
  value.showcases.anime = [favorite];
  value.showcases.vn = [{ ...favorite, id: 'vndb:v11', source: 'vndb', kind: 'vn' }];
  assert.equal(identity.profileShowcase(value, 'anime').title, 'Favorite media');
  assert.equal(identity.profileShowcase(value, 'anime').items.length, 2);
  assert.equal(identity.profileShowcase(value, 'vn').hidden, true);
  value.modules = ['vn', 'characters'];
  assert.equal(identity.profileShowcase(value, 'vn').hidden, false);
  assert.equal(identity.profileShowcase(value, 'vn').items.length, 1);
  value.mediaLayout = 'separate';
  assert.deepEqual(identity.profileShowcase(value, 'anime').items, [favorite]);
  assert.equal(identity.normalizeIdentity({ mediaLayout: 'invalid' }).mediaLayout, 'separate');
});
const bind = async (path, bindings, exports) => {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(ast).replace(/^export /, '')).join('\n');
  return new Function(...Object.keys(bindings), `${compile(body)}; return {${exports}};`)(...Object.values(bindings));
};
test('profile crop batches pointer updates, clamps focus, and cancels pending work on close', async () => {
  const scheduled = new Map(), changes = [], cleanups = [];
  let sequence = 0;
  const { ProfileImageEditor } = await bind('../features/ProfileImageEditor.tsx', {
    React, useState: value => [value, () => {}], useRef: value => ({ current: value }),
    useEffect: action => { const cleanup = action(); if (cleanup) cleanups.push(cleanup); },
    requestAnimationFrame: action => { scheduled.set(++sequence, action); return sequence; },
    cancelAnimationFrame: id => scheduled.delete(id),
    IdentityImage: 'img', ImagePlus: 'i', RotateCcw: 'i', Trash2: 'i', Upload: 'i', UserRound: 'i',
  }, 'ProfileImageEditor');
  const element = ProfileImageEditor({ kind: 'avatar', image: identity.emptyImage(), hasImage: true, enabled: true, onChange: image => changes.push(image), onUpload() {}, onRemove() {} });
  const find = node => React.isValidElement(node) ? node.props.onPointerDown ? node : React.Children.toArray(node.props.children).map(find).find(Boolean) : null;
  const crop = find(element);
  crop.props.onPointerDown({ clientX: 100, clientY: 100, pointerId: 1, preventDefault() {}, currentTarget: { getBoundingClientRect: () => ({ width: 200, height: 200 }), setPointerCapture() {} } });
  for (let i = 1; i <= 20; i++) crop.props.onPointerMove({ clientX: 100 + i, clientY: 100 - i });
  assert.equal(scheduled.size, 1); assert.equal(changes.length, 0);
  scheduled.values().next().value();
  assert.deepEqual(changes.map(image => [image.x, image.y]), [[40, 60]]);
  crop.props.onPointerMove({ clientX: 1000, clientY: -1000 });
  crop.props.onPointerUp();
  assert.deepEqual(changes.at(-1), { ...identity.emptyImage(), x: 0, y: 100 });
  assert.equal(scheduled.size, 0);
  crop.props.onPointerMove({ clientX: 0, clientY: 0 });
  assert.equal(scheduled.size, 0);
  cleanups.forEach(cleanup => cleanup());
});
test('upload preparation validates inputs, downsizes large images, and releases image memory', async () => {
  let closed = 0, drawn = 0, outputType = 'image/webp';
  const bitmap = { width: 4096, height: 2048, close() { closed++; } };
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage() { drawn++; } }), toBlob: callback => callback(new Blob(['image'], { type: outputType })) };
  const { prepareProfileImage } = await bind('../services/profile-storage.ts', {
    createImageBitmap: async () => bitmap, document: { createElement: () => canvas },
  }, 'prepareProfileImage');
  for (const input of [{ type: 'image/svg+xml', size: 100 }, { type: 'image/png', size: 0 }, { type: 'image/png', size: 9 * 1024 * 1024 }]) await assert.rejects(prepareProfileImage(input), /JPEG, PNG, or WebP/);
  const image = await prepareProfileImage({ type: 'image/png', size: 100 });
  assert.equal(image.type, 'image/webp'); assert.equal(canvas.width, 2048); assert.equal(canvas.height, 1024); assert.equal(drawn, 1); assert.equal(closed, 1);
  outputType = 'image/png';
  await assert.rejects(prepareProfileImage({ type: 'image/png', size: 100 }), /does not support WebP/);
  assert.equal(closed, 2);
  bitmap.width = bitmap.height = 10000;
  await assert.rejects(prepareProfileImage({ type: 'image/png', size: 100 }), /dimensions/);
  assert.equal(closed, 3);
});
test('combined layout visibility and ordering move media as one section', async () => {
  const { profileLayoutRows, toggleProfileModule, moveProfileModule } = await bind('../services/profile-layout.ts', identity, 'profileLayoutRows,toggleProfileModule,moveProfileModule');
  const value = { ...identity.defaultIdentity(), mediaLayout: 'combined' };
  assert.deepEqual(profileLayoutRows(value), ['bio', 'progress', 'anime', 'characters', 'activity']);
  assert.deepEqual(moveProfileModule(value, 'anime', -1), ['bio', 'anime', 'vn', 'progress', 'characters', 'activity']);
  assert.deepEqual(toggleProfileModule(value, 'anime', false), ['bio', 'progress', 'characters', 'activity']);
  assert.deepEqual(toggleProfileModule({ ...value, modules: ['bio', 'characters'] }, 'anime', true), ['bio', 'characters', 'anime', 'vn']);
  assert.deepEqual(moveProfileModule(value, 'bio', -1), value.modules);
});
test('favorite character search preserves both catalogues and filters unsafe artwork', async () => {
  const profile = await import(url(await readFile(new URL('../services/profile.ts', import.meta.url), 'utf8')));
  const calls = [];
  const fetch = async (endpoint, options) => {
    calls.push({ endpoint, body: JSON.parse(options.body), signal: options.signal });
    if (endpoint.includes('anilist')) return { ok: true, json: async () => ({ data: { Page: { characters: [{ id: 1, name: { full: 'Naruto' }, image: { large: 'https://s4.anilist.co/naruto.jpg' } }, { id: 2, name: { full: 'Unsafe' }, image: { large: 'javascript:alert(1)' } }] } } }) };
    return { ok: true, json: async () => ({ results: [
      { id: 'c1', name: 'Safe', image: { url: 'https://t.vndb.org/safe.jpg', sexual: 0, violence: 0 } },
      { id: 'c3', name: 'Explicit', image: { url: 'https://t.vndb.org/explicit.jpg', sexual: 2, violence: 0 } },
    ] }) };
  };
  const { searchProfileArtwork } = await bind('../services/profile-artwork.ts', { ...identity, ...profile, fetch }, 'searchProfileArtwork');
  const signal = new AbortController().signal;
  assert.equal((await searchProfileArtwork('Naruto', 'characters', 'anilist', signal)).length, 1);
  assert.deepEqual(calls[0].body.variables, { search: 'Naruto' });
  const characters = await searchProfileArtwork('Safe', 'characters', 'vndb', signal);
  assert.deepEqual(characters.map(item => item.id), ['vndb:c1']);
  assert.deepEqual(calls[1].body.filters, ['search', '=', 'Safe']);
  assert.ok(calls.every(call => call.signal instanceof AbortSignal));
  assert.deepEqual(await searchProfileArtwork('  ', 'characters', 'anilist', signal), []);
  assert.equal(calls.length, 2);
});
test('artwork choices expose selected state, duplicate prevention and safe title text', async () => {
  const { ArtworkGrid } = await bind('../features/ProfileArtworkPicker.tsx', { React, Check }, 'ArtworkGrid');
  const html = renderToStaticMarkup(React.createElement(ArtworkGrid, { items: [{ ...favorite, title: '<script>unsafe</script>' }], selected: [favorite.id], onSelect() {} }));
  assert.match(html, /aria-pressed="true"/); assert.match(html, /disabled=""/);
  assert.doesNotMatch(html, /<script>/); assert.match(html, /&lt;script&gt;/);
});
test('anime cast lookup uses the selected AniList work and returns shared character identities', async () => {
  const calls = [];
  const fetch = async (_url, options) => {
    calls.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ data: { Media: { characters: {
      nodes: [
        { id: 1, name: { full: 'Naruto' }, image: { large: 'https://s4.anilist.co/naruto.jpg' } },
        { id: 2, name: { full: 'Missing art' } },
      ], pageInfo: { hasNextPage: true },
    } } } }) };
  };
  const { getAnimeCast } = await bind('../services/profile-artwork.ts', { ...identity, fetch }, 'getAnimeCast');
  const signal = new AbortController().signal;
  const cast = await getAnimeCast('anilist:20', 2, signal);
  assert.deepEqual(calls[0].variables, { id: 20, page: 2 });
  assert.match(calls[0].query, /Media\(id: \$id, type: ANIME/);
  assert.equal(cast.hasNextPage, true);
  assert.deepEqual(cast.items.map(item => [item.id, item.kind]), [['anilist:1', 'characters']]);
  await assert.rejects(getAnimeCast('vndb:v20', 1, signal), /Choose an anime from AniList/);
  assert.equal(calls.length, 1);
});
test('identity normalization rejects unsafe URLs, malformed favorites and private fields', () => {
  const value = identity.normalizeIdentity({ accent: '__proto__', bio: 'x'.repeat(2200), privateSettings: { email: 'secret' }, avatar: { url: 'javascript:alert(1)', zoom: 99 }, modules: ['bio', 'bio', 'journal'], showcases: { anime: [favorite, favorite, { ...favorite, source: 'vndb' }, { ...favorite, id: 'anilist:3', title: '' }] } });
  assert.equal(value.accent, 'cyan'); assert.equal(value.bio.length, 2000); assert.equal(value.avatar.url, ''); assert.equal(value.avatar.zoom, 3);
  assert.deepEqual(value.modules, ['bio']); assert.deepEqual(value.showcases.anime, [favorite]); assert.equal(value.privateSettings, undefined);
  for (const value of ['https://s4.anilist.co.evil.test/a', 'https://user:secret@s4.anilist.co/a', 'https://s4.anilist.co:1234/a', 'data:image/svg+xml,a']) assert.equal(identity.safeArtwork(value), false);
  assert.equal(identity.validShowcaseId('vndb:c1', 'vndb', 'characters'), true);
  assert.equal(identity.validShowcaseId('vndb:v1', 'vndb', 'characters'), false);
});
test('public projection never carries journal, routes, private tags or sharing preferences', () => {
  assert.deepEqual(identity.publicLibraryEntry({ kitsuId: '20', title: 'Naruto', status: 'watching', watchedEpisodes: 4, notes: 'secret', personalTags: ['secret'], routes: ['secret'], shareNoteActivity: false }), { kitsuId: '20', title: 'Naruto', status: 'watching', watchedEpisodes: 4 });
  assert.deepEqual(identity.publicLibraryEntry({ title: { notes: 'secret' }, genres: ['Action', { notes: 'secret' }], updatedAt: { notes: 'secret' }, score: NaN }), { genres: ['Action'] });
});
test('public library entries synchronize only valid anime filler ranges and rewatch selections', () => {
  const entry = { kitsuId: 'anilist:20', title: 'Naruto', status: 'completed', skippedAnimeFiller: '26,101-106,104,97', skipFillerOnRewatches: true, notes: 'private' };
  assert.deepEqual(identity.publicLibraryEntry(entry), {
    kitsuId: 'anilist:20', title: 'Naruto', status: 'completed', skippedAnimeFiller: '26, 97, 101–106', skipFillerOnRewatches: true,
  });
  for (const patch of [{ kitsuId: 'manga:20' }, { kitsuId: 'v123' }, { showType: 'MOVIE' }, { skippedAnimeFiller: '26, note' },
    { skippedAnimeFiller: '' }, { skippedAnimeFiller: '1–25001' }, { skippedAnimeFiller: { notes: 'private' } }]) {
    assert.ok(!('skippedAnimeFiller' in identity.publicLibraryEntry({ ...entry, ...patch })));
    assert.ok(!('skipFillerOnRewatches' in identity.publicLibraryEntry({ ...entry, ...patch })));
  }
  assert.ok(!('skippedAnimeFiller' in identity.publicLibraryEntry(entry, false)));
});
test('library sync publishes saved choices, clears them, and keeps the mirror working with older rules', async () => {
  const id = 'anilist:20';
  const saved = { kitsuId: id, title: 'Naruto', status: 'completed', skippedAnimeFiller: '26, 97', skipFillerOnRewatches: true };
  const current = new Map();
  const errors = [];
  let receive, stop, preview, catalogue, acceptsFiller = false, attempts = 0;
  const toDocs = rows => [...rows].map(([id, data]) => ({ id, data: () => data }));
  const { usePublicLibrary } = await bind('../features/usePublicLibrary.ts', {
    publicLibraryEntry: identity.publicLibraryEntry,
    useState: initial => initial === null
      ? [preview ?? null, update => { if (typeof update === "function") preview = update(preview); else catalogue = update; }]
      : [initial, message => errors.push(message)],
    useEffect: effect => { stop = effect(); },
    collection: (_db, path) => path,
    doc: (_db, path) => path.split('/').at(-1),
    getDocsFromServer: async () => ({ docs: toDocs(current) }),
    onSnapshot: (_ref, _options, callback) => { receive = callback; return () => {}; },
    writeBatch: () => {
      const writes = [];
      return {
        set: (id, data) => writes.push([id, data]),
        delete: id => writes.push([id, null]),
        async commit() {
          attempts++;
          if (!acceptsFiller && writes.some(([, data]) => data?.skippedAnimeFiller)) {
            throw Object.assign(new Error('Previous rules'), { code: 'permission-denied' });
          }
          for (const [id, data] of writes) {
            if (data) current.set(id, data); else current.delete(id);
          }
        },
      };
    },
  }, 'usePublicLibrary');
  const sync = async entry => {
    receive({ metadata: {}, docs: toDocs([[id, entry]]) });
    await new Promise(resolve => setImmediate(resolve));
  };
  usePublicLibrary({}, 'test', 'owner');
  await sync({ ...saved, notes:'private', vnJournal:{}, personalTags:['private'] });
  assert.equal(catalogue.entries[0].title, saved.title);
  assert.equal(catalogue.owner[0].notes,'private');
  for (const metadata of [{fromCache:true},{hasPendingWrites:true}]) {
    receive({metadata,docs:[]});
    assert.equal(catalogue.owner.length,1);
  }
  for (const key of ['notes','vnJournal','personalTags']) assert.ok(!(key in catalogue.entries[0]));
  assert.equal(attempts, 2);
  assert.deepEqual(current.get(id), identity.publicLibraryEntry(saved, false));
  assert.deepEqual(preview.byId.get(id), { skippedAnimeFiller: '26, 97', skipFillerOnRewatches: true });
  await sync({ ...saved, score: 8 });
  assert.equal(attempts, 3);
  assert.equal(current.get(id).score, 8);
  assert.equal(preview.uid, 'owner');
  stop();
  acceptsFiller = true;
  usePublicLibrary({}, 'test', 'owner');
  await sync(saved);
  assert.deepEqual(current.get(id), identity.publicLibraryEntry(saved));
  await sync({ ...saved, skippedAnimeFiller: '' });
  assert.equal(current.get(id).skippedAnimeFiller, undefined);
  assert.equal(current.get(id).skipFillerOnRewatches, undefined);
  assert.equal(preview.byId.size, 0);
  await sync({ ...saved, hiddenFromStats: true });
  assert.equal(current.has(id), false);
  await sync({ ...saved, hiddenFromStats: false, franchiseName: 'New group' });
  assert.equal(current.get(id).franchiseName, 'New group');
  assert.ok(!('hiddenFromStats' in current.get(id)));
  stop();
  const book = {kitsuId:'manga:11',title:'Book',status:'watching',mediaType:'manga',readingTimeHours:0.75,notes:'private'};
  usePublicLibrary({}, 'test', 'owner', false);
  await sync(book);
  assert.equal(current.get(id).readingTimeHours,undefined);
  assert.equal(preview.byId.get(id).readingTimeHours,0.75);
  stop();
  usePublicLibrary({}, 'test', 'owner', true);
  await sync(book);
  assert.equal(current.get(id).readingTimeHours,0.75);
  assert.ok(!('notes' in current.get(id)));
  await sync({...book,readingTimeHours:0});
  assert.ok(!('readingTimeHours' in current.get(id)));
  assert.ok(errors.every(error => error === ''));
  stop();
});
test('bio escapes HTML and keeps spoilers closed', async () => {
  const { ProfileBio } = await bind('../features/ProfileBio.tsx', { React }, 'ProfileBio');
  const html = renderToStaticMarkup(React.createElement(ProfileBio, { text: '**Bold** *Italic* ||Secret ending|| <img src=x onerror=alert(1)>' }));
  assert.match(html, /<strong>Bold<\/strong>/); assert.match(html, /<em>Italic<\/em>/);
  assert.match(html, /<details/); assert.doesNotMatch(html, /<details[^>]*open|<img|<script/);
  assert.match(html, /&lt;img/);
});
test('profile save commits identity and showcases atomically, removes replaced files, protects active uploads', async () => {
  const writes = [], removed = [], objects = ['old', 'current', 'recent', 'orphan'].map(name => ({ fullPath: `profile-images/owner/${name}.webp` }));
  const current = { revision: 2, avatar: { path: objects[0].fullPath }, banner: { path: '' } };
  const draft = identity.defaultIdentity(); draft.showcases.anime = [favorite];
  const bindings = { ...identity, crypto: { randomUUID: () => 'current' }, getStorage: () => ({}), ref: (_storage, fullPath) => ({ fullPath }), doc: (...args) => args.slice(1).join('/'), uploadBytes: async () => {}, getDownloadURL: async () => 'https://firebasestorage.googleapis.com/v0/b/demo/o/profile-images%2Fowner%2Fcurrent.webp?alt=media',
    runTransaction: async (_db, action) => action({ get: async () => ({ data: () => current }), set: (...args) => writes.push(args) }),
    getDocFromServer: async () => ({ data: () => ({ avatar: { path: objects[1].fullPath }, banner: { path: '' } }) }),
    listAll: async () => ({ items: objects }), getMetadata: async object => ({ timeCreated: new Date(Date.now() - (object.fullPath.includes('orphan') ? 7200000 : 1000)).toISOString() }), deleteObject: async object => removed.push(object.fullPath),
  };
  const { saveProfileIdentity } = await bind('../services/profile-storage.ts', bindings, 'saveProfileIdentity');
  const result = await saveProfileIdentity({ app: {} }, 'test', 'owner', draft, { avatar: new Blob(['test']) }, 2);
  assert.equal(result.revision, 3); assert.equal(result.cleanupPending, false); assert.equal(writes.length, 4);
  assert.equal(writes[0][1].showcases, undefined); assert.deepEqual(writes[1][1].items, [favorite]);
  assert.deepEqual(removed, [objects[0].fullPath, objects[3].fullPath]);
  writes.length = 0; removed.length = 0;
  await assert.rejects(saveProfileIdentity({ app: {} }, 'test', 'owner', draft, { avatar: new Blob(['test']) }, 1), /another window/);
  assert.equal(writes.length, 0); assert.deepEqual(removed, [objects[1].fullPath]);
});

test('franchise edits preserve Steam data and restore profile visibility on unhide', async () => {
  const entry = { id: 'game:steam:123', mediaType: 'game' };
  const privateLog = { mediaType: 'game', steamPlaytime: { minutes: 900 }, shareOnProfile: true, notes: 'private' };
  const data = new Map([['journal', privateLog], ['sharedGames', { playtimeMinutes: 900 }]]);
  const { updateFranchise } = await bind('../services/franchise-settings.ts', {
    ...await bind('../services/game-library.ts',{},'sharedGameFields'),
    gameEntry: item => item.mediaType === 'game',
    doc: (...args) => ({ id: args.at(-1), path: args.at(-2).split('/').at(-1) }),
    sharedGames: () => 'sharedGames', deleteField: () => undefined,
    runTransaction: (_db, handler) => handler({
      get: ref => ({ data: () => structuredClone(data.get(ref.path)) }),
      set: (ref, value) => data.set(ref.path,value),
      update: (ref, patch) => Object.assign(data.get(ref.path), patch),
      delete: ref => data.delete(ref.path),
    }),
  }, 'updateFranchise');
  const change = patch => updateFranchise({}, 'test', 'owner', [entry], patch);
  await change({ franchiseName: 'Test group' });
  assert.equal(data.get('sharedGames').franchiseName, 'Test group');
  assert.equal(data.get('sharedGames').notes, undefined);
  await change({ hiddenFromStats: true });
  assert.equal(data.has('sharedGames'), false);
  assert.equal(privateLog.hiddenFromStats, true);
  await change({ hiddenFromStats: false });
  assert.equal(privateLog.shareOnProfile, true);
  assert.equal(privateLog.steamPlaytime.minutes, 900);
  assert.equal(data.has('sharedGames'), true);
  assert.equal(data.get('sharedGames').notes,undefined);
  assert.equal(data.get('sharedGames').steamPlaytime,undefined);
});

test('public VN projection keeps the effective hours and excludes private Steam and journal fields', () => {
  const result = identity.publicLibraryEntry({ kitsuId: 'v1', title: 'Example', status: 'completed', mediaType: 'vn',
    vnPlaytimeHours: 79 / 60, notes: 'Private', vnJournal: { baselineMinutes: 130, steamPlaytime: { steamId: 'private' } } });
  assert.equal(result.vnPlaytimeHours, 79 / 60);
  assert.ok(!('vnJournal' in result) && !('notes' in result));
});

test('ranked characters keep catalogue IDs and readable public captions after saving',async()=>{
  const {captionText,parseCaption,moveFavorite}=await import(url(await service('character-caption')));
  const caption={name:'Example',medium:'Manga',role:'Supporting',work:'Title',reason:'A memorable arc.'};
  const row={...favorite,kind:'characters',title:captionText(caption)};
  const value=identity.normalizeIdentity({showcases:{characters:[row]}});
  assert.deepEqual(parseCaption(value.showcases.characters[0].title),caption);
  assert.equal(identity.showcaseUrl(row),'https://anilist.co/character/20');
  assert.equal(parseCaption('Unchanged').name,'Unchanged');
  const old=['a','b','c','d'];
  assert.deepEqual(moveFavorite(old,0,3),['b','c','d','a']);
  assert.deepEqual(moveFavorite(old,2,0),['c','a','b','d']);
  assert.deepEqual(moveFavorite(old,-1,0),old);
  assert.deepEqual(old,['a','b','c','d']);
});
test('manga title search and cast use manga catalogue IDs, not anime titles',async()=>{
  const calls=[];
  const fetch=async(_,opts)=>{
    const body=JSON.parse(opts.body);calls.push(body);
    return {ok:true,json:async()=>({data:{Page:{media:[{id:42,title:{english:'Example'},coverImage:{large:favorite.imageUrl}}]},Media:{characters:{nodes:[]}}}})};
  };
  const {getAnimeCast,searchProfileArtwork}=await bind('../services/profile-artwork.ts',{...identity,fetch},'getAnimeCast,searchProfileArtwork');
  const signal=new AbortController().signal;
  const [item]=await searchProfileArtwork('Example','anime','anilist',signal,true);
  await getAnimeCast(item.id,1,signal,true);
  assert.ok(calls.every(c=>/type:\s*MANGA/.test(c.query)));
  assert.equal(calls[1].variables.id,42);
});
test('review projection excludes all private material and preserves spoiler flags for each medium',async()=>{
  const {reviewFields,readMoments}=await import(url((await service('moments')).replace("from './profile'", "from '"+url(profileSource)+"'")));
  const moment={id:'one',kind:'Quote',location:'Private',text:'Private text',favorite:true,spoiler:true};
  assert.deepEqual(readMoments([moment,moment,null]),[moment]);
  for(const [id,medium] of [['anilist:10','anime'],['manga:10','manga'],['v10','vn'],['game:steam:10','game']]){
    const item={id,title:'Work',imageUrl:'',notes:'Private',moments:[moment],steamPlaytime:{steamId:'Private'}};
    const payload=reviewFields(item,' Selected text ',8.5,true);
    assert.deepEqual(payload,{animeKitsuId:id,animeTitle:'Work',animeImageUrl:'',mediaType:medium,type:'micro_review',noteContent:'Selected text',spoiler:true,context:'reviewed 8.5/10',reviewScore:8.5});
    assert.ok(!('moments' in identity.publicLibraryEntry(item)));
    assert.equal(reviewFields({...item,hiddenFromStats:true},'Text',7,false),null);
    assert.equal(reviewFields(item,'',7,false),null);
    assert.equal(reviewFields(item,'Text',7.2,false),null);
  }
});

test('library sync scales with changed documents and preserves confirmed entries', async () => {
  let receive, catalogue, projections = 0, reads = 0, writes = 0, initialReads = 0;
  const publicRows = new Map();
  const { usePublicLibrary: startLibrary } = await bind('../features/usePublicLibrary.ts', {
    publicLibraryEntry: entry => { projections++; return identity.publicLibraryEntry(entry); },
    useEffect: effect => effect(),
    useState: value => [value, update => {
      if (update?.owner) catalogue = update;
      if (typeof update === 'string') assert.equal(update,'');
    }],
    doc: (_db,path) => path.split('/').at(-1), collection: (_,path) => path,
    onSnapshot: (_,options,callback) => { receive=callback; return () => {}; },
    getDocsFromServer: async () => { initialReads++; return {docs:[]}; },
    writeBatch: () => ({
      set(id,data) { writes++; publicRows.set(id,data); },
      delete(id) { writes++; publicRows.delete(id); }, async commit() {},
    }),
  },'usePublicLibrary');
  const row = (id, extras={}) => ({id:String(id),data:()=>{reads++; return {title:'Title '+id,status:'watching',score:5,...extras};}});
  const send = async (docs, changes=[], metadata={}) => {
    receive({docs,metadata,docChanges:()=>changes.map(doc=>({doc}))});
    await new Promise(done=>setImmediate(done));
  };
  for (const size of [100,500,1000,5000]) {
    publicRows.clear();
    startLibrary({},'demo','owner');
    const docs=Array.from({length:size},(_,i)=>row(i+1));
    projections=reads=writes=0;
    const start=performance.now();
    await send(docs);
    const elapsed=performance.now()-start;
    assert.deepEqual([projections,reads,writes],[size,size,size]);
    const first=catalogue.owner[0];
    projections=reads=writes=0;
    docs[1]=row(2,{score:8});
    await send(docs,[docs[1]],{hasPendingWrites:true});
    assert.equal(publicRows.get('2').score,5);
    const edit=performance.now();
    await send(docs);
    console.log(size+' titles: initial '+elapsed.toFixed(2)+'ms, confirmed edit '+(performance.now()-edit).toFixed(2)+'ms');
    assert.deepEqual([projections,reads,writes],[1,1,1]);
    assert.equal(catalogue.owner[0],first);
    assert.equal(publicRows.get('2').score,8);
    await send(docs);
    assert.equal(projections,1);
    docs[1]=row(2,{score:8,notes:'private'});
    await send(docs,[docs[1]]);
    assert.equal(writes,1);
    docs[1]=row(2,{hiddenFromStats:true});
    await send(docs,[docs[1]]);
    assert.equal(publicRows.has('2'),false);
    const removed=docs.pop();
    await send(docs,[removed]);
    assert.equal(publicRows.has(removed.id),false);
    assert.equal(publicRows.size,size-2);
  }
  assert.equal(initialReads,4);
});

test('overlapping portrait loads share in-flight IDs and cache only within an app and database', async () => {
  const calls=[], updates=[], db={};
  const {useCommunityPortraits:mount}=await bind('../features/CommunityIdentity.tsx',{
    useEffect:fn=>fn(), useState:()=>[null,value=>updates.push(value)],
    documentId:()=>'', where:(_key,_op,ids)=>ids, query:(_ref,ids)=>ids, collection:()=>null,
    getDocs:async ids=>{calls.push(ids); return {docs:ids.map(id=>({id,data:()=>({avatar:{url:id}})}))};},
    normalizeIdentity:value=>value,
  },'useCommunityPortraits');
  mount(db,'app',['one','two']);
  mount(db,'app',['two','three']);
  assert.deepEqual(calls,[['one','two'],['three']]);
  await new Promise(done=>setImmediate(done));
  assert.ok(updates.some(s=>s.values.two && s.values.three));
  mount(db,'app',['two']);
  assert.equal(calls.length,2);
  mount({},'app',['two']);
  mount(db,'another',['two']);
  assert.equal(calls.length,4);
});
