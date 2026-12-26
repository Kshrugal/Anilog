import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the real component with deterministic hooks and an in-memory database.
// No Firebase account or production data is used by these tests.
const source = await readFile(new URL('../features/Pages.tsx', import.meta.url), 'utf8');
const parsed = ts.createSourceFile('Pages.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'AnimeDetailsModal');
assert.ok(component, 'detail editor must exist');
const controls = await readFile(new URL('../features/TitleControls.tsx', import.meta.url), 'utf8');
const scoreSource = controls.slice(controls.indexOf('export function ScoreControl')).replace('export function', 'function');
const compiled = ts.transpileModule(scoreSource + '\n' + component.getText(parsed), {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compileService = text => ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const compiledUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const serviceSource = name => readFile(new URL(`../services/${name}.ts`, import.meta.url), 'utf8');
const serviceUrl = async name => compiledUrl(compileService(await serviceSource(name)));
const loadService = async name => import(await serviceUrl(name));
const { readVnJournal, validVnProgress, vnJournalFields, newVnRun, vnDateValid, vnJournalWithTotal } = await loadService('vn-journal');
const [profileUrl, fillerUrl, franchiseUrl] = await Promise.all(['profile', 'anime-filler', 'franchises'].map(serviceUrl));
const { profileMediaType } = await import(profileUrl);
const { publicLibraryEntry } = await import(compiledUrl(compileService(await serviceSource('profile-identity'))
  .replace("from './profile'", `from '${profileUrl}'`).replace("from './anime-filler'", `from '${fillerUrl}'`)));
const { trackingDay, progressLimit, progressActivityContext } = await loadService('tracking');
const { sharedTitleId, titleLinkPath } = await loadService('title-links');
assert.equal(titleLinkPath('anilist:9253'), '/search?title=anilist%3A9253');
assert.equal(titleLinkPath('v2002'), '/search?title=v2002');
assert.equal(titleLinkPath('manga:30013'), '/search?title=manga%3A30013');
assert.equal(titleLinkPath('20'), '/search?title=20');
for (const raw of ['v0', 'anilist:-1', 'v20/path', 'https://example.com', ' v99', 'v12345678901']) assert.equal(sharedTitleId(raw), '');
const { parseFillerEpisodes, formatFillerEpisodes, animeFillerGuide } = await import(fillerUrl);
const analyticsSource = compileService(await serviceSource('analytics'))
  .replace("from './franchises'", `from '${franchiseUrl}'`).replace("from './anime-filler'", `from '${fillerUrl}'`);
const { runtimeFor, exactTime, timeFor } = await import(compiledUrl(analyticsSource));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function harness({ failSave = false, missingId = false, mediaPromise, animeOverride, account, latest, reducedMotion = true, viewer } = {}) {
  const pendingRead = deferred();
  const states = [];
  const dependencies = [];
  const effects = [];
  const writes = [];
  const activity = [];
  let closes = 0;
  let cursor = 0;
  let tree;
  const props = {
    anime: animeOverride || { ...(missingId ? {} : { id: 'v123' }), title: 'A visual novel', mediaType: 'vn', genres: [] },
    db: {}, userId: 'test-owner', ownerId: 'test-owner', username: 'Tester', hideFollowing: account === 'visitor-preview', onClose() { closes++; },
    ...viewer,
  };
  const sandbox = {
    MediumIcon: 'MediumIcon', LogSkeleton: 'LogSkeleton',
    React: { createElement: (type, attributes, ...children) => type?.name === 'ScoreControl'
      ? type(attributes) : ({ type, props: attributes || {}, children }) },
    motion: { div: 'div', button: 'button' }, AnimatePresence: 'AnimatePresence', DetailBanner: 'DetailBanner', useReducedMotion: () => reducedMotion,
    CloseIcon: 'CloseIcon', StarIcon: 'StarIcon', HeartIcon: 'HeartIcon', ClockIcon: 'ClockIcon', MinusIcon: 'MinusIcon', PlusIcon: 'PlusIcon', ChevronDownIcon: 'ChevronDownIcon', CopyIcon: 'CopyIcon', runtimeFor, exactTime,
    parseFillerEpisodes, formatFillerEpisodes, timeFor, AnimeFillerEditor: 'AnimeFillerEditor',
    ThemeContext: {}, useContext: () => ({ theme: { progressbar: 'bg-blue-500', button: 'bg-blue-500' } }),
    useMemo: compute => compute(),
    useCallback: callback => callback,
    mediaFollowingId: anime => anime.id || '', MediaFollowing: 'MediaFollowing', MediaPoster: 'MediaPoster', TileArtwork: 'TileArtwork',
    titleLinkPath, useDialogFocus: () => ({ current: null }),
    MomentEditor:'MomentEditor', readMoments:value=>value || [], readVnJournal, validVnProgress, vnJournalFields, profileMediaType, progressActivityContext, VnJournal: 'VnJournal',
    vnSynopsis: text => text, VN_PLATFORMS: {}, VN_LANGUAGES: {},
    auth: { currentUser: account ? { uid: 'test-owner', isAnonymous: account === 'anonymous' } : null },
    useRef: initial => { const index = cursor++; if (!(index in states)) states[index] = { current: initial }; return states[index]; },
    fetchMediaDetails: () => mediaPromise || Promise.resolve({ attributes: {} }),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!dependencies[index] || deps.some((value, i) => value !== dependencies[index][i])) {
        dependencies[index] = deps;
        effects.push(callback);
      }
    },
    createPortal: value => value,
    document: { body: { style: {} }, addEventListener() {}, removeEventListener() {} },
    collection: (_db, path) => ({ path }),
    doc: (parent, path, id) => parent.path ? { path: parent.path, id: path || 'activity-id' } : { path, id },
    trackingDay, progressLimit, recentActivityId: id => id, serverTimestamp: () => 1, FOLLOWER_ACTIVITY_AUDIENCE: 'followers',
    progressActivityData: (_uid, _name, _title, _id, _poster, mediaType, progress, previous) => ({ type: 'progress', context: progressActivityContext(mediaType, progress, previous) }),
    getDocFromServer: () => pendingRead.promise,
    setDoc: async (ref, data) => { if (failSave) throw new Error('Offline'); writes.push({ ref, data }); },
    runTransaction: async (_db, update) => {
      if (failSave) throw new Error('Offline');
      return update({ get: () => latest || pendingRead.promise, set: (ref, data) => writes.push({ ref, data }) });
    },
    logActivity: async entry => { activity.push(entry); }, appId: 'test-app',
    console: { error() {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(compiled, sandbox);
  const render = () => {
    cursor = 0;
    tree = sandbox.AnimeDetailsModal(props);
    for (const effect of effects.splice(0)) effect();
    return tree;
  };
  const walk = value => {
    if (!value || typeof value !== 'object') return [];
    if (Array.isArray(value)) return value.flatMap(walk);
    return [value, ...(value.children || []).flatMap(walk)];
  };
  const nodes = () => walk(tree);
  const saveButton = () => nodes().find(node => node.type === 'button' && node.children.includes('Update Log'));
  const rateButton = rating => nodes().find(node => node.props['aria-label'] === `Rate ${rating} out of 10`);
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); render(); };
  render();
  return { pendingRead, writes, activity, render, nodes, saveButton, rateButton, flush, get closes() { return closes; } };
}

assert.equal(harness({ account: 'member' }).nodes().find(node => node.type === 'MediaFollowing')?.props.mediaId, 'v123');
const animated = harness({ reducedMotion: false });
const exit = () => animated.nodes().find(node => node.type === 'AnimatePresence');
animated.nodes().find(node => node.props['aria-label'] === 'Close details').props.onClick();
animated.render();
assert.equal(animated.closes, 0, 'the overlay stays mounted for exit');
assert.equal(animated.nodes().some(node => node.props.role === 'dialog'), false);
exit().props.onExitComplete();
assert.equal(animated.closes, 1);

const portrait = 'https://example.test/poster.jpg';
const artwork = cover => harness({ animeOverride: { id: 'anilist:20', title: 'Anime', attributes: { posterImage: { original: portrait }, coverImage: { original: cover } } } }).nodes().find(node => node.type === 'DetailBanner');
assert.equal(artwork(portrait), undefined, 'portrait covers are not painted behind the dialog');
assert.equal(artwork('https://example.test/banner.jpg')?.props.src, 'https://example.test/banner.jpg');
for (const account of [undefined, 'anonymous', 'visitor-preview']) {
  assert.ok(!harness({ account }).nodes().some(node => node.type === 'MediaFollowing'));
}

const saved = { status: 'watching', watchedEpisodes: 35, score: 8.5, notes: 'Keep this note', favorite: true };
const editor = harness();
assert.equal(editor.saveButton().props.disabled, true, 'saving is disabled before the library read completes');
await editor.saveButton().props.onClick();
assert.equal(editor.writes.length, 0, 'even direct handler invocation cannot overwrite an unread log');
editor.pendingRead.resolve({ exists: () => true, data: () => saved });
await editor.flush();
assert.equal(editor.saveButton().props.disabled, false);
editor.rateButton(3).props.onMouseEnter();
editor.render();
assert.equal(editor.rateButton(8).props['aria-pressed'], false, 'decimal score is not silently rounded');
await editor.saveButton().props.onClick();
assert.equal(editor.writes[0].data.score, 8.5, 'hovering must not change the saved score');
assert.equal(editor.writes[0].data.watchedEpisodes, 35);
assert.equal(editor.writes[0].data.notes, 'Keep this note');
assert.equal(editor.writes[0].data.favorite, true);

const halfPointEditor = harness();
halfPointEditor.pendingRead.resolve({ exists: () => false });
await halfPointEditor.flush();
halfPointEditor.rateButton(7).props.onClick();
halfPointEditor.render();
halfPointEditor.nodes().find(node => node.props['aria-label'] === 'Increase score by half a point').props.onClick();
halfPointEditor.render();
await halfPointEditor.saveButton().props.onClick();
assert.equal(halfPointEditor.writes[0].data.score, 7.5);

const readingProgressEditor = harness();
readingProgressEditor.pendingRead.resolve({ exists: () => true, data: () => ({ ...saved, watchedEpisodes: 10 }) });
await readingProgressEditor.flush();
readingProgressEditor.nodes().find(node => node.props['aria-label'] === 'Increase reading progress by 5 percent').props.onClick();
readingProgressEditor.render();
assert.equal(readingProgressEditor.nodes().find(node => node.props['aria-label'] === 'Reading progress').props.value, 15);
await readingProgressEditor.saveButton().props.onClick();
assert.equal(readingProgressEditor.writes[0].data.watchedEpisodes, 15);
assert.equal(readingProgressEditor.writes.map(w=>w.data).find(item => item.type === 'progress')?.context, 'read 15% of');

const legacyVn = { ...saved, vnPlaytimeHours: 12.5, vnEndingsCompleted: 3, vnRoute: 'Private route', platform: 'Switch', status: 'completed' };
const vnEditor = harness();
vnEditor.pendingRead.resolve({ exists: () => true, data: () => legacyVn });
await vnEditor.flush();
const journalCard = vnEditor.nodes().find(node => node.type === 'VnJournal');
const journal = journalCard.props.journal;
assert.equal(journal.runs[0].routes[0].name, legacyVn.vnRoute);
assert.equal(journal.runs[0].platform, 'Switch');
assert.equal(journal.runs[0].milestone, 'main', 'legacy completion does not assume 100% clear');
assert.equal(journal.baselineMinutes, 750);
assert.equal(journal.baselineEndings, 3);
assert.equal(vnDateValid('2024-02-29'), true);
assert.equal(vnDateValid('2026-02-29'), false);
const replay = { ...newVnRun('replay-1', 'Replay'), bookmark: 'Spoiler checkpoint', milestone: 'full', endings: [{ id: 'ending-1', name: 'Secret ending', unlocked: true }],
  sessions: [{ id: 'session-1', date: '2026-11-20', minutes: 90, routeId: '' }] };
journalCard.props.onChange({ ...journal, activeId: replay.id, runs: [...journal.runs, replay] });
vnEditor.render();
await vnEditor.saveButton().props.onClick();
const storedVn = vnEditor.writes[0].data;
assert.equal(storedVn.vnPlaytimeHours, 14);
assert.equal(storedVn.vnEndingsCompleted, 4);
assert.equal(storedVn.vnJournal.revision, 1);
assert.equal(vnJournalFields(readVnJournal(storedVn)).vnPlaytimeHours, 14, 'reopening never double-counts sessions');
assert.equal(readVnJournal(storedVn).runs[0].milestone, 'main');
assert.equal(readVnJournal(storedVn).runs[1].milestone, 'full');
const savedJournal = readVnJournal(storedVn);
assert.equal(vnJournalWithTotal(savedJournal, 89), null, 'setting the total cannot erase saved sessions');
const corrected = vnJournalWithTotal(savedJournal, 180);
assert.equal(corrected.runs[1].sessions[0].minutes, 90);
assert.equal(vnJournalFields(corrected).vnPlaytimeHours, 3, 'the corrected total goes into the same hours field used by Stats');
const linkedNovel = { ...corrected, steamPlaytime: { appId: 303310, steamId: '76561198000000001', minutes: 300, include: true } };
assert.equal(vnJournalFields(linkedNovel).vnPlaytimeHours, 5, 'overlapping Steam and journal hours are counted once');
assert.equal(vnJournalFields(vnJournalWithTotal(linkedNovel, 360)).vnPlaytimeHours, 6, 'a larger manual journal total still counts');
assert.equal(vnJournalFields({ ...linkedNovel, steamPlaytime: { ...linkedNovel.steamPlaytime, include: false } }).vnPlaytimeHours, 3);
const quickVn = harness();
quickVn.pendingRead.resolve({ exists: () => true, data: () => storedVn });
await quickVn.flush();
assert.equal(await quickVn.nodes().find(node => node.type === 'VnJournal').props.onSave(corrected), true);
quickVn.render();
assert.equal(quickVn.closes, 0, 'saving from the time panel leaves the title open');
assert.equal(quickVn.writes[0].data.vnPlaytimeHours, 3);
assert.equal(timeFor(quickVn.writes[0].data).minutes, 180, 'Stats reads the new time without counting catalogue estimates or sessions twice');
assert.equal(quickVn.nodes().find(node => node.type === 'VnJournal').props.journal.revision, 2);
const combined = harness();
combined.pendingRead.resolve({ exists: () => true, data: () => ({ ...saved, watchedEpisodes: 10 }) });
await combined.flush();
const combinedJournal = combined.nodes().find(node => node.type === 'VnJournal').props;
const session = { id: 'four-hours', date: '2026-11-29', minutes: 240, routeId: '', progress: 20 };
const withSession = { ...combinedJournal.journal, runs: [{ ...combinedJournal.journal.runs[0], sessions: [session] }] };
combined.rateButton(2).props.onClick();
combined.render();
assert.equal(await combined.nodes().find(node => node.type === 'VnJournal').props.onSave(withSession, { progress: 20 }), true);
combined.render();
assert.equal(combined.writes[0].data.watchedEpisodes, 20);
assert.equal(combined.writes[0].data.vnPlaytimeHours, 4);
assert.deepEqual(combined.writes[0].data.vnJournal.runs[0].sessions[0], session);
assert.ok(!('score' in combined.writes[0].data), 'an unfinished rating edit is not part of the session save');
assert.deepEqual(combined.writes[1].data, { type: 'progress', context: 'read 20% of' });
assert.equal(combined.activity.length, 0, 'all session writes were part of the same transaction');
assert.equal(combined.nodes().find(node => node.props['aria-label'] === 'Reading progress').props.value, 20);
assert.ok(!('vnJournal' in publicLibraryEntry(combined.writes[0].data)));

const timeOnly = harness();
timeOnly.pendingRead.resolve({ exists: () => true, data: () => ({ ...saved, watchedEpisodes: 10 }) });
await timeOnly.flush();
await timeOnly.nodes().find(node => node.type === 'VnJournal').props.onSave(withSession, {});
assert.equal(timeOnly.writes.length, 1);
assert.ok(!('watchedEpisodes' in timeOnly.writes[0].data));
assert.equal(timeOnly.activity.length, 0);

const manga = harness({ animeOverride: { kitsuId: 'manga:30013', title: 'One Piece', mediaType: 'manga', chapterCount: 0 } });
manga.pendingRead.resolve({ exists: () => true, data: () => ({ ...saved, watchedEpisodes: 11, mediaType: 'manga' }) });
await manga.flush();
const chapters = manga.nodes().find(node => node.props['aria-label'] === 'Chapters read');
chapters.props.onChange({ target: { value: '16' } });
manga.render();
await manga.saveButton().props.onClick();
assert.equal(manga.writes[0].data.watchedEpisodes, 16);
assert.equal(manga.writes[0].data.totalEpisodes, 0);
assert.equal(manga.writes[0].data.mediaType, 'manga');
assert.equal(manga.writes[1].data.context, 'read chapters 12–16 of');
assert.equal(manga.activity.length, 0);
for (const minutes of [0, 137, 4187]) {
  const confirmed = vnJournalFields({ ...corrected, steamPlaytime: { ...linkedNovel.steamPlaytime, minutes, override: true } });
  const owner = { ...storedVn, ...confirmed };
  const visitor = publicLibraryEntry(owner);
  assert.equal(Math.round(timeFor(owner).minutes), minutes);
  assert.equal(Math.round(timeFor(visitor).minutes), minutes);
  assert.equal(confirmed.vnJournal.runs[1].sessions[0].minutes, 90);
  assert.ok(!JSON.stringify(visitor).includes('76561198000000001'));
}
const projection = publicLibraryEntry(storedVn);
assert.equal(projection.vnPlaytimeHours, 14);
assert.ok(!('vnJournal' in projection) && !('vnRoute' in projection) && !('vnEndingsCompleted' in projection) && !('platform' in projection));
const staleVn = harness({ latest: { exists: () => true, data: () => storedVn } });
staleVn.pendingRead.resolve({ exists: () => true, data: () => legacyVn });
await staleVn.flush();
await staleVn.saveButton().props.onClick();
staleVn.render();
assert.equal(staleVn.writes.length, 0, 'an older tab cannot overwrite saved sessions');
assert.ok(staleVn.nodes().some(node => node.props.role === 'alert'));

const failure = harness();
failure.pendingRead.reject(new Error('Permission denied'));
await failure.flush();
assert.equal(failure.saveButton().props.disabled, true, 'read failures cannot unlock saving');
assert.ok(failure.nodes().some(node => node.props.role === 'alert'));
await failure.saveButton().props.onClick();
assert.equal(failure.writes.length, 0);

const invalid = harness({ missingId: true });
await invalid.saveButton().props.onClick();
assert.equal(invalid.writes.length, 0, 'missing identity cannot write the undefined document');

const offline = harness({ failSave: true });
offline.pendingRead.resolve({ exists: () => false });
await offline.flush();
await offline.saveButton().props.onClick();
offline.render();
assert.ok(offline.nodes().some(node => node.props.role === 'alert'), 'save failure is visible to the user');

console.log('Detail editor behavioral tests passed.');

const metadata = deferred();
const hydrated = harness({ animeOverride: { kitsuId: 'anilist:1', title: 'Saved title', totalEpisodes: 12 }, mediaPromise: metadata.promise });
hydrated.pendingRead.resolve({ exists: () => true, data: () => ({ status: 'watching', watchedEpisodes: 20, score: 8.5 }) });
await hydrated.flush();
metadata.resolve({ attributes: { canonicalTitle: 'Provider title', episodeCount: 24, episodeLength: 22, posterImage: { original: 'https://example.test/poster.jpg' }, genres: ['Drama'] } });
await hydrated.flush();
await hydrated.saveButton().props.onClick();
assert.equal(hydrated.writes[0].data.watchedEpisodes, 20, 'fresh provider total prevents clamping to stale saved total');
assert.equal(hydrated.writes[0].data.totalEpisodes, 24);
assert.equal(hydrated.writes[0].data.imageUrl, 'https://example.test/poster.jpg');
assert.deepEqual([...hydrated.writes[0].data.genres], ['Drama']);
assert.equal(hydrated.writes[0].data.durationMinutes, 22);

for (const change of [false,true]) {
  const edit = harness({ animeOverride: { kitsuId: 'anilist:1', title: 'Saved title', totalEpisodes: 12 }, mediaPromise: metadata.promise });
  edit.pendingRead.resolve({ exists:()=>true, data:()=>({status:'watching',imageUrl:'saved.jpg', watchedEpisodes:5}) });
  await edit.flush();
  const picker = edit.nodes().find(node=>node.type==='TileArtwork');
  assert.equal(picker.props.value,'saved.jpg');
  if (change) { picker.props.choose('new.jpg'); edit.render(); }
  await edit.saveButton().props.onClick();
  assert.equal(edit.writes[0].data.imageUrl,change?'new.jpg':'saved.jpg');
}

console.log('Deferred public metadata hydration tests passed.');

for (const [episodes, expected] of [[6, 'watched episode 6 of'], [4, undefined]]) {
  const editor = harness({ animeOverride: { kitsuId: 'anilist:1', title: 'Saved title', totalEpisodes: 12 } });
  editor.pendingRead.resolve({ exists: () => true, data: () => ({ status: 'watching', watchedEpisodes: 5 }) });
  await editor.flush();
  editor.nodes().find(node => node.props['aria-label'] === 'Episodes watched').props.onChange({ target: { value: episodes } });
  editor.render();
  await editor.saveButton().props.onClick();
  assert.equal(editor.writes.map(w=>w.data).find(entry => entry.type === 'progress')?.context, expected);
}

const narutoData = { status: 'completed', watchedEpisodes: 220, score: '8.5', completedAt: '2026-01-15' };
const narutoTile = { kitsuId: '11', title: 'Naruto', totalEpisodes: 220 };
const narutoFiller = animeFillerGuide('kitsu:11').episodes;
const fillerEditor = editor => editor.nodes().find(node => node.type === 'AnimeFillerEditor');
const skipping = harness({ animeOverride: narutoTile });
skipping.pendingRead.resolve({ exists: () => true, data: () => narutoData });
await skipping.flush();
fillerEditor(skipping).props.onChange('221');
skipping.render();
assert.equal(await skipping.saveButton().props.onClick(), false);
assert.equal(skipping.writes.length, 0);
fillerEditor(skipping).props.onChange(narutoFiller);
fillerEditor(skipping).props.onRewatchesChange(true);
skipping.render();
assert.equal(await skipping.saveButton().props.onClick(), true);
assert.equal(skipping.writes[0].data.skippedAnimeFiller, narutoFiller);
assert.equal(skipping.writes[0].data.skipFillerOnRewatches, true);
assert.equal(skipping.writes[0].data.watchedEpisodes, 220);
assert.equal(skipping.writes[0].data.status, 'completed');
assert.equal(skipping.writes[0].data.startedAt, null, 'filler edits do not invent a start date for a past completion');
assert.equal(skipping.writes[0].data.completedAt, narutoData.completedAt);
assert.deepEqual(skipping.activity, []);
assert.equal(fillerEditor(manga), undefined);

const restoreFiller = harness({ animeOverride: narutoTile });
restoreFiller.pendingRead.resolve({ exists: () => true, data: () => ({
  ...narutoData, startedAt: '2026-01-16', skippedAnimeFiller: narutoFiller, skipFillerOnRewatches: true,
}) });
await restoreFiller.flush();
assert.equal(fillerEditor(restoreFiller).props.value, narutoFiller);
assert.equal(fillerEditor(restoreFiller).props.applyToRewatches, true);
fillerEditor(restoreFiller).props.onChange('');
restoreFiller.render();
assert.equal(await restoreFiller.saveButton().props.onClick(), true);
assert.equal(restoreFiller.writes[0].data.skippedAnimeFiller, '');
assert.equal(restoreFiller.writes[0].data.skipFillerOnRewatches, false);
assert.deepEqual(restoreFiller.activity, []);
console.log('Filler selection saves and clears without changing progress or publishing activity.');

const publicNaruto = publicLibraryEntry({ ...narutoTile, ...narutoData, skippedAnimeFiller: narutoFiller, durationMinutes: 23 });
const sharedSummary = editor => editor.nodes().find(node => node.type === 'p' && node.children.includes('49h 50m estimated watch time · '));
const guestNaruto = harness({ animeOverride: narutoTile, viewer: { userId: null, ownerId: 'friend', readOnly: true } });
guestNaruto.pendingRead.resolve({ exists: () => true, data: () => publicNaruto });
await guestNaruto.flush();
assert.ok(sharedSummary(guestNaruto));
assert.equal(fillerEditor(guestNaruto), undefined);

const visitorNaruto = harness({ animeOverride: narutoTile, viewer: {
  sharedProgress: { username: 'Friend', status: 'completed', progress: '220 / 220 eps', entry: publicNaruto },
} });
visitorNaruto.pendingRead.resolve({ exists: () => true, data: () => ({ status: 'watching', watchedEpisodes: 5 }) });
await visitorNaruto.flush();
assert.ok(sharedSummary(visitorNaruto));
assert.equal(fillerEditor(visitorNaruto).props.value, '', 'visitors only edit their own filler selection');

const ownerVisitorPreview = harness({ animeOverride: narutoTile, viewer: { readOnly: true, visitorPreviewLog: publicNaruto } });
await ownerVisitorPreview.flush();
assert.ok(sharedSummary(ownerVisitorPreview), 'visitor preview uses the saved selection while the shared mirror lags');
assert.equal(fillerEditor(ownerVisitorPreview), undefined);

const keyboard = harness();
keyboard.pendingRead.resolve({ exists: () => true, data: () => saved });
await keyboard.flush();
function press(key) {
  let prevented = false;
  const active = keyboard.nodes().find(node => node.props['aria-label']?.startsWith('Rate ') && node.props.tabIndex === 0);
  active.props.onKeyDown({ key, currentTarget: {}, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  keyboard.render();
}
press('ArrowLeft');
assert.equal(keyboard.rateButton(8).props['aria-pressed'], true);
press('Home');
press('ArrowLeft');
assert.equal(keyboard.rateButton(1).props['data-fill'], 'empty');
press('End');
press('ArrowRight');
assert.equal(keyboard.rateButton(10).props['aria-pressed'], true);
press('ArrowLeft');
assert.equal(keyboard.rateButton(10).props['data-fill'], 'half');
keyboard.nodes().find(node => node.props['aria-label'] === 'Close details').props.onClick();
keyboard.render();
assert.equal(keyboard.closes, 0);
keyboard.nodes().find(node => node.children.includes('Keep editing')).props.onClick();
keyboard.render();
await keyboard.saveButton().props.onClick();
assert.equal(keyboard.writes[0].data.score, 9.5);
assert.equal(keyboard.writes[0].data.notes, saved.notes);

const ongoing = harness({ animeOverride: { id: 'anilist:19', title: 'Ongoing series', mediaType: 'anime' } });
ongoing.pendingRead.resolve({ exists: () => false });
await ongoing.flush();
ongoing.nodes().find(node => node.props.id === 'episode-number').props.onChange({ target: { value: '190' } });
ongoing.render();
await ongoing.saveButton().props.onClick();
assert.equal(ongoing.writes[0].data.watchedEpisodes, 190, 'unknown episode counts have no artificial 100-episode cap');

const sequel = { id: 'anilist:200', attributes: { canonicalTitle: 'Sequel', posterImage: {}, siteUrl: 'https://anilist.co/anime/200' } };
let opened;
const relatedEditor = harness({
  animeOverride: { id: 'anilist:199', title: 'Original', mediaType: 'anime' },
  mediaPromise: Promise.resolve({ attributes: { relations: [{ relationType: 'SEQUEL', media: sequel }] } }),
  viewer: { onRelated: item => { opened = item; } },
});
relatedEditor.pendingRead.resolve({ exists: () => false });
await relatedEditor.flush();
relatedEditor.rateButton(9).props.onClick();
relatedEditor.render();
relatedEditor.nodes().find(node => node.props.href === sequel.attributes.siteUrl).props.onClick({ preventDefault() {} });
relatedEditor.render();
assert.equal(opened, undefined);
relatedEditor.nodes().find(node => node.children.includes('Discard')).props.onClick();
assert.equal(opened, sequel);
assert.equal(relatedEditor.writes.length, 0);
console.log('Rating shortcuts, unsaved edits, episode entry and related title navigation passed.');

const withDraft=harness();
withDraft.pendingRead.resolve({exists:()=>true,data:()=>saved});
await withDraft.flush();
const privateEntry={id:'draft',kind:'Review draft',text:'Secret',location:'Route',favorite:false,spoiler:true};
withDraft.nodes().find(n=>n.type==='MomentEditor').props.onChange([privateEntry]);
withDraft.render();
await withDraft.saveButton().props.onClick();
assert.equal(withDraft.writes[0].data.moments[0].text,'Secret');
assert.ok(!JSON.stringify(withDraft.activity).includes('Secret'));

const animeOverride = { kitsuId:'anilist:1', title:'Series', totalEpisodes:12 };
const beforeFinish = { status:'watching', watchedEpisodes:11, updatedAt:1 };
for (const latest of [undefined, {...beforeFinish, updatedAt:2}, {...beforeFinish, watchedEpisodes:12}, null]) {
  const edit = harness({animeOverride, latest:latest === undefined ? undefined : {exists:()=>Boolean(latest),data:()=>latest}});
  edit.pendingRead.resolve({exists:()=>true,data:()=>beforeFinish});
  await edit.flush();
  edit.nodes().find(node=>node.props['aria-label']==='Episodes watched').props.onChange({target:{value:12}});
  edit.render();
  await edit.saveButton().props.onClick();
  if (latest !== undefined) assert.equal(edit.writes.length,0,'changed or deleted anime must not be overwritten');
  else {
    assert.equal(edit.writes[0].data.status,'completed');
    assert.equal(edit.writes[0].data.watchedEpisodes,12);
    assert.deepEqual(edit.writes.slice(1).map(w=>w.data.context),['completed']);
  }
}
const finalSession = harness();
finalSession.pendingRead.resolve({exists:()=>true,data:()=>({...saved, watchedEpisodes:95})});
await finalSession.flush();
const journalEditor = finalSession.nodes().find(node=>node.type==='VnJournal').props;
assert.equal(await journalEditor.onSave(journalEditor.journal,{progress:100}),true);
assert.equal(finalSession.writes[0].data.status,'completed');
assert.equal(finalSession.writes[1].data.context,'completed');
console.log('Stale anime saves, final episodes and VN session completion passed.');

for (const minutes of ['45','60','-1','1.5','','15']) {
  const edit=harness({animeOverride:{kitsuId:'manga:111',title:'Book',mediaType:'manga',chapterCount:10}});
  edit.pendingRead.resolve({exists:()=>true,data:()=>({status:'watching',score:0,watchedEpisodes:2,readingTimeHours:1.25,mediaType:'manga'})});
  await edit.flush();
  const field=name=>edit.nodes().find(node=>node.props['aria-label']===name).props;
  assert.equal(field('Reading hours').value,'1');
  assert.equal(field('Reading minutes').value,'15');
  field('Reading minutes').onChange({target:{value:minutes}});
  if (!minutes) field('Reading hours').onChange({target:{value:''}});
  edit.render();
  await edit.saveButton().props.onClick();
  if (['60','-1','1.5'].includes(minutes)) assert.equal(edit.writes.length,0);
  else {
    assert.equal(edit.writes.length,1,'time-only edit stays silent');
    const log=edit.writes[0].data;
    assert.equal(log.watchedEpisodes,2);
    assert.equal(timeFor(log).minutes,minutes ? 60+Number(minutes) : 0);
    assert.equal(timeFor(publicLibraryEntry(log)).minutes,timeFor(log).minutes);
  }
}
console.log('Manga time entry, validation, clearing, privacy and public totals passed.');

for (const [id,mediaType] of [['anilist:2','anime'],['manga:2','manga'],['v2','vn']]) {
  const log={status:'watching',watchedEpisodes:3,score:3,mediaType,updatedAt:1};
  const hiddenEdit=harness({animeOverride:{kitsuId:id,title:'Quiet',mediaType}, latest:{exists:()=>true,data:()=>({...log,hiddenFromStats:true})}});
  hiddenEdit.pendingRead.resolve({exists:()=>true,data:()=>log});
  await hiddenEdit.flush();
  hiddenEdit.rateButton(8).props.onClick();
  hiddenEdit.render();
  await hiddenEdit.saveButton().props.onClick();
  assert.equal(hiddenEdit.writes.length,1,'hiding a title in another tab suppresses public ratings for '+mediaType);
  assert.equal(hiddenEdit.writes[0].data.score,8);
}
console.log('Hidden anime, manga and VN editor saves stay quiet.');
