import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const cacheSource = await readFile(new URL('../services/media-cache.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(cacheSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { createMediaCache, mediaDetailsCache } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const profileSource = await readFile(new URL('../services/profile.ts', import.meta.url), 'utf8');
const profileCode = ts.transpileModule(profileSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const cardMedia = await import(`data:text/javascript;base64,${Buffer.from(profileCode).toString('base64')}`);
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

let time = 0;
let calls = 0;
const cache = createMediaCache({ now: () => time });
const slow = deferred();
const load = () => { calls++; return slow.promise; };
const first = cache.get('v1', load);
const second = cache.get('v1', load);
assert.equal(first, second, 'simultaneous reads share a request');
await Promise.resolve();
assert.equal(calls, 1);
time = 500;
slow.resolve({ id: 'v1' });
await first;
time = 300_499;
assert.deepEqual(await cache.get('v1', load), { id: 'v1' });
assert.equal(calls, 1, 'cache hit does not refetch');
time = 300_500;
await cache.get('v1', async () => { calls++; return { id: 'v1', refreshed: true }; });
assert.equal(calls, 2, 'TTL starts on completion and expires at five minutes');

const failed = deferred();
const errors = [cache.get('error', () => failed.promise), cache.get('error', () => failed.promise)];
failed.reject(new Error('offline'));
assert.ok((await Promise.allSettled(errors)).every(result => result.status === 'rejected'));
assert.equal(await cache.get('error', async () => 'retry'), 'retry', 'failed requests are cleared');
await assert.rejects(cache.get('throw', () => { throw new Error('sync'); }));
assert.equal(await cache.get('throw', async () => 'retry'), 'retry');

const bounded = createMediaCache();
let boundedCalls = 0;
const read = key => bounded.get(key, async () => { boundedCalls++; return key; });
for (let i = 0; i < 100; i++) await read(String(i));
await read('0');
await read('100');
await read('0');
assert.equal(boundedCalls, 101, 'recently used entry survives eviction');
await read('1');
assert.equal(boundedCalls, 102, 'default capacity evicts the least recently used of 100 entries');
assert.throws(() => createMediaCache({ maxEntries: 0 }), RangeError);

const app = await readFile(new URL('../App.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('App.tsx', app, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const loader = tree.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations]).find(node => node.name.getText(tree) === 'fetchMediaDetails');
const requests = [];
const context = vm.createContext({
  mediaDetailsCache, structuredClone, AbortSignal, KITSU_API_URL: 'https://kitsu.io/api/edge',
  getAniListMedia: async id => { requests.push(id); return { id, attributes: { canonicalTitle: 'Anime' } }; },
  fetchVnDetails: async id => {
    requests.push(id);
    return { id, attributes: { canonicalTitle: 'Test VN', episodeCount: 0, estimatedLengthMinutes: 1800, averageRating: 88.5 } };
  },
  fetch: async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ data: { id: '17', attributes: { canonicalTitle: 'Kitsu anime' } } }) };
  },
});
vm.runInContext(ts.transpileModule(`const ${loader.getText(tree)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
const fetchDetails = id => context.fetchDetails(id);
vm.runInContext('globalThis.fetchDetails = fetchMediaDetails', context);
const [vn, duplicate] = await Promise.all([fetchDetails('v17'), fetchDetails('v17')]);
assert.equal(requests.length, 1);
assert.notEqual(vn, duplicate, 'callers receive independent metadata objects');
vn.attributes.canonicalTitle = 'Edited locally';
assert.equal((await fetchDetails('v17')).attributes.canonicalTitle, 'Test VN');
assert.equal(duplicate.attributes.episodeCount, 0);
assert.equal(duplicate.attributes.estimatedLengthMinutes, 1800);
assert.equal(duplicate.attributes.averageRating, 88.5);
await Promise.all([fetchDetails(17), fetchDetails('17'), fetchDetails('anilist:17'), fetchDetails('anilist:17')]);
assert.equal(requests.length, 3, 'provider identities remain separate; numeric/string IDs deduplicate');

const component = name => tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
const transpile = node => ts.transpileModule(node.getText(tree).replace(/^export /, ''), {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
const profile = deferred();
let cleanups = [], subscriptions = 0, unsubscribed = 0;
const cleanup = () => { cleanups.forEach(stop => stop?.()); cleanups = []; };
const notifications = vm.createContext({
  React: { createElement: () => null }, motion: { aside: 'aside' }, ActivityTime:'time', BellIcon: 'bell', CloseIcon: 'close',
  useState: initial => [initial, () => {}], useEffect: effect => { cleanups.push(effect()); },
  useDialogFocus:()=>({current:null}), followedIds: friends => friends, useCommunityPortraits: () => ({}),
  subscribeCommunityActivity: () => { subscriptions++; return () => { unsubscribed++; }; },
  doc: () => ({}), appId: 'test',
  onSnapshot: (_,next) => {
    subscriptions++;
    profile.promise.then(data=>{next(data);next(data);});
    return () => { unsubscribed++; };
  },
  query: () => ({}), collection: () => ({}), orderBy: () => ({}), limit: () => ({}),
  createPortal: value => value, document: { body: {}, addEventListener() {}, removeEventListener() {} },
});
vm.runInContext(transpile(component('NotificationCenter')), notifications);
vm.runInContext('NotificationCenter({db: {}, userId: "test"})', notifications);
cleanup();
profile.resolve({ data: () => ({ friends: [] }) });
await new Promise(resolve => setImmediate(resolve));
assert.equal(subscriptions, 1, 'closing before profile resolution never attaches the activity listener');
assert.equal(unsubscribed, 1);
vm.runInContext('NotificationCenter({db: {}, userId: "test"})', notifications);
await new Promise(resolve => setImmediate(resolve));
assert.equal(subscriptions, 3);
cleanup();
assert.equal(unsubscribed, 3, 'all mounted listeners are unsubscribed');

vm.runInContext('NotificationCenter({db:{},userId:"test",preferences:{value:{disabled:["activity"]}}})', Object.assign(notifications,{categories:{activity:'Following'}}));
await new Promise(resolve=>setImmediate(resolve));
assert.equal(subscriptions,4,'disabled activity only subscribes to the profile');
cleanup();
assert.equal(unsubscribed,4);
let opened = 0, incremented = 0;
let nextFrame = 0;
const frames = new Map();
const cardCleanups = [];
const cards = vm.createContext({
  ...cardMedia,
  React: { createElement: (type, props, ...children) => ({ type, props, children }) },
  motion: { div: 'div' }, ThemeContext: {}, useContext: () => ({ theme: {} }),
  useMotionValue: () => ({ set() {} }), useSpring: value => value, useTransform: () => 0, useMotionTemplate: () => '',
  useRef: () => ({ current: null }), useEffect: effect => cardCleanups.push(effect()), useMemo: fn => fn(),
  window: { matchMedia: query => ({ matches: !query.includes('reduced-motion') }) },
  requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
  cancelAnimationFrame: id => frames.delete(id),
  PlusIcon: 'plus', HeartIcon: 'heart', StarIcon: 'star', MediaPoster: 'poster',
  open: () => { opened++; }, increment: () => { incremented++; },
});
vm.runInContext(transpile(component('AnimeCard')), cards);
for (const viewMode of ['grid', 'list']) {
  for (const mediaType of ['anime', 'vn']) {
    cards.viewMode = viewMode;
    cards.mediaType = mediaType;
    const card = vm.runInContext('AnimeCard({anime: {title: "Test", mediaType}, viewMode, onCardClick: open, onQuickIncrement: increment})', cards);
    assert.equal(card.props.layout, 'position');
    assert.equal(card.props.tabIndex, 0);
    for (const key of ['Enter', ' ']) {
      let prevented = false;
      card.props.onKeyDown({ key, target: card, currentTarget: card, preventDefault() { prevented = true; } });
      assert.ok(prevented);
    }
    card.props.onKeyDown({ key: 'Enter', target: {}, currentTarget: card });
    const walk = node => !node || typeof node !== 'object' ? [] : [node, ...(node.children || []).flat(Infinity).flatMap(walk)];
    const button = walk(card).find(node => node.type === 'button');
    assert.match(button.props['aria-label'], mediaType === 'vn' ? /5% reading/ : /1 episode/);
    assert.match(viewMode === 'list' ? button.props.className : walk(card).find(node => node.children?.includes(button))?.props.className, /opacity-100/);
    button.props.onClick({ stopPropagation() {} });
  }
}
assert.equal(opened, 8, 'Enter/Space open cards, nested controls do not');
assert.equal(incremented, 4);
const catalogueCard = vm.runInContext('AnimeCard({anime: {title: "Novel", mediaType: "vn"}, onCardClick: open, catalogueMeta: {subtitle: "~8h", communityScore: "8.2/10"}})', cards);
assert.equal(catalogueCard.props['aria-description'], '~8h. Community score 8.2/10');
assert.equal(typeof catalogueCard.props.onMouseMove, 'function', 'catalogue tiles keep the shared tilt handler');
assert.match(JSON.stringify(catalogueCard), /"type":"poster","props":\{"src":""/, 'missing catalogue covers use an in-app fallback');
assert.doesNotMatch(JSON.stringify(catalogueCard), /placehold\.co/, 'filtered covers do not make a third-party placeholder request');
const posterSource = await readFile(new URL('../features/MediaPoster.tsx', import.meta.url), 'utf8');
let failedPoster = '';
const posterSandbox = vm.createContext({
  React: { createElement: (type, props, ...children) => ({ type, props, children }) },
  BookOpen: 'book', useState: () => [failedPoster, value => { failedPoster = value; }],
});
const posterCode = ts.transpileModule(posterSource.replace(/^import .*$/gm, '').replace('export function', 'function'), {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
const poster = vm.runInContext(posterCode + '\nMediaPoster;', posterSandbox);
const posterProps = { src: 'https://example.test/poster.jpg', alt: 'Novel', className: '' };
poster(posterProps).props.onError();
assert.equal(poster(posterProps).props['aria-label'], 'Novel poster unavailable');
assert.equal(poster({ ...posterProps, src: 'https://example.test/replacement.jpg' }).type, 'img');
const tilted = vm.runInContext('AnimeCard({anime: {title: "Tilt"}, onCardClick: open})', cards);
let measurements = 0;
const pointer = { clientX: 10, clientY: 20, currentTarget: { getBoundingClientRect() { measurements++; return { width: 100, height: 150, left: 0, top: 0 }; } } };
tilted.props.onMouseMove(pointer);
tilted.props.onMouseMove(pointer);
assert.equal(frames.size, 1, 'pointer events are coalesced into one frame');
assert.equal(measurements, 0, 'pointer events do not synchronously measure layout');
tilted.props.onMouseLeave();
assert.equal(frames.size, 0, 'leaving cancels pending tilt');
tilted.props.onMouseMove(pointer);
for (const cleanup of cardCleanups) cleanup?.();
assert.equal(frames.size, 0, 'unmount cancels pending tilt');
console.log('Media cache, loader, tile keyboard controls, and notification cleanup tests passed (mocked, no data writes).');
