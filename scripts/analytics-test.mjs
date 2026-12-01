import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';
const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
const source = await readFile(new URL('../services/analytics.ts', import.meta.url), 'utf8');
const franchiseSource = await readFile(new URL('../services/franchises.ts', import.meta.url), 'utf8');
const franchiseUrl = `data:text/javascript;base64,${Buffer.from(compile(franchiseSource)).toString('base64')}`;
const analyticsUrl = `data:text/javascript;base64,${Buffer.from(compile(source).replace(/from ['"]\.\/franchises['"]/, `from '${franchiseUrl}'`)).toString('base64')}`;
const helpers = await import(analyticsUrl);
const tasteSource = compile(await readFile(new URL('../services/taste.ts', import.meta.url), 'utf8'))
  .replace("'./franchises'", `'${franchiseUrl}'`).replace("'./analytics'", `'${analyticsUrl}'`);
const { analyzeTaste, plannedTastePicks, tasteFranchises, tasteStories } = await import(`data:text/javascript;base64,${Buffer.from(tasteSource).toString('base64')}`);

const { analyze, timeFor, suggestedGroup, remainingAnime, remainingManga } = helpers;
const entries = [
  { id: '1', title: 'Story', status: 'completed', totalEpisodes: '12', watchedEpisodes: '99', durationMinutes: 20, score: 8.5, completedAt: '2026-11-01', repeatCount: 2 },
  { id: '2', title: 'Story Season 2', status: 'completed', totalEpisodes: 12, score: 9.4 },
  { id: '3', title: '星', status: 'completed', watchedEpisodes: 3, score: '10', completedAt: '2026-02-31' },
  { id: '4', title: '夜', status: 'on_hold', watchedEpisodes: 3, totalEpisodes: 2 },
  { id: 'v1', title: 'Novel', status: 'reading', watchedEpisodes: 80, vnPlaytimeHours: '5' },
  { id: 'v2', title: 'Other Novel', status: 'completed', watchedEpisodes: 100 },
  { id: '5', title: 'Future', status: 'planning', totalEpisodes: 12, watchedEpisodes: 0 },
];
test('separate listing counts and reproducible legacy grouping, without non-Latin merging in explorer', () => {
  const result = analyze(entries);
  assert.equal(result.completedAnime, 3); assert.equal(result.completedVns, 1);
  assert.equal(result.legacyCompletedGroups, 2);
  assert.equal(result.groups.find(g => g.name === 'Story').entries.length, 2);
  assert.ok(result.groups.find(g => g.name === '星')); assert.ok(result.groups.find(g => g.name === '夜'));
  assert.equal(result.statuses.paused, 1); assert.equal(result.statuses.watching, 1); assert.equal(result.statuses.planned, 1);
});
test('completed anime uses exact identities across catalogues and keeps individual seasons and specials', () => {
  const completed = [
    { kitsuId: 'anilist:20', title: 'Naruto', status: 'completed', repeatCount: 5 },
    { kitsuId: '9', title: 'Naruto', status: 'COMPLETED' },
    { kitsuId: 'kitsu:10', anilistId: 20, title: 'Naruto', status: 'completed' },
    { kitsuId: 'anilist:1735', title: 'Naruto: Shippuden', status: 'completed' },
    { kitsuId: 'anilist:12345', title: 'Naruto', status: 'completed' },
    { kitsuId: 'manga:30011', title: 'Naruto', status: 'completed' },
    { id: '55', title: 'Visual Novel', status: 'completed', attributes: { mediaType: 'vn' } },
    { kitsuId: 'anilist:42', title: 'Still watching', status: 'watching', watchedEpisodes: 12, totalEpisodes: 12 },
  ];
  const catalogue = { 'anilist:20': { key: 'anilist:20', title: 'Naruto', type: 'ANIME', aliases: ['kitsu:9'] } };
  const result = analyze(completed, {}, true, { catalogue });
  assert.equal(result.completedAnime, 3);
  assert.equal(result.completedAnimeListings, 5);
  assert.equal(result.completedManga, 1);
  assert.equal(result.completedVns, 1);
  assert.equal(analyze(completed).completedAnime, 4, 'unverified titles remain separate');
});
test('numeric bounded progress, real VN logged hours only, explicit repeat assumption', () => {
  const result = analyze(entries);
  assert.equal(result.episodes, 29); assert.equal(result.minutes, 540);
  assert.equal(result.estimatedTitles, 1); assert.equal(result.missingVnTime, 1);
  assert.equal(result.missingAnimeTime, 3, 'unknown runtimes are excluded, never guessed as 24 minutes');
  assert.equal(timeFor(entries[0], true).episodes, 36);
  assert.equal(timeFor(entries[4], true).minutes, 300);
  assert.equal(timeFor({ watchedEpisodes: Infinity, totalEpisodes: 'bad', durationMinutes: -1 }).minutes, 0);
});
test('exact decimal ratings and upper-inclusive bins exclude invalid scores', () => {
  const result = analyze([...entries, { score: -4 }, { score: 11 }, { score: Infinity }]);
  assert.equal(result.rated, 3); assert.equal(result.median, 9.4); assert.equal(result.mean, 27.9 / 3);
  assert.equal(result.buckets[8].length, 1); assert.equal(result.buckets[9].length, 2);
});
test('valid completion dates only; custom groups cannot change title counts or mutate library', () => {
  const before = JSON.stringify(entries); const result = analyze(entries, { '1': 'Custom', '2': 'Custom' });
  assert.equal(result.years['2026'].entries.length, 1); assert.equal(result.undatedCompleted, 3);
  assert.equal(result.completedAnime, 3); assert.equal(result.groups.find(g => g.name === 'Custom').entries.length, 2);
  assert.equal(JSON.stringify(entries), before);
  assert.equal(suggestedGroup('Story II'), 'Story'); assert.equal(suggestedGroup('星'), '星');
});
test('backlog excludes VNs and finished/dropped titles; missing totals stay unknown', () => {
  assert.deepEqual(remainingAnime([...entries, { status: 'watching' }]), { minutes: 0, unknown: 2 });
  const empty = analyze([]); assert.equal(empty.mean, 0); assert.equal(empty.median, 0); assert.equal(empty.minutes, 0);
});
test('manga context cannot inflate completed anime, episode counts, or anime queue time', () => {
  const manga = { id: 'anilist:30012', title: 'Bleach', mediaType: 'manga', status: 'completed', watchedEpisodes: 700, totalEpisodes: 700 };
  const result = analyze([manga]);
  assert.equal(result.completedAnime, 0); assert.equal(result.completedManga, 1); assert.equal(result.episodes, 0); assert.equal(result.minutes, 0);
  assert.equal(result.chaptersRead, 700);
  assert.equal(remainingAnime([{ ...manga, status: 'watching' }]).minutes, 0);
});
const mangaEntries = [
  { kitsuId: 'manga:30011', title: 'Naruto', status: 'completed', completedAt: '2026-11-01', watchedEpisodes: 200, totalEpisodes: 700, repeatCount: 3, score: 8.5, genres: ['Action', 'Action'] },
  { kitsuId: 'manga:30013', title: 'One Piece', status: 'reading', watchedEpisodes: 75, totalEpisodes: 1000, genres: ['Adventure'] },
  { kitsuId: 'manga:99', title: 'Reading queue', status: 'reading', watchedEpisodes: 35, genres: ['Action', 'Adventure'] },
  { kitsuId: 'manga:100', title: 'Future title', status: 'planned', totalEpisodes: 12 },
  { kitsuId: 'manga:101', title: 'Unrecorded progress', status: 'completed', totalEpisodes: 30 },
];
test('manga totals use saved chapter progress across rankings and timelines; forecasts use only known lengths', () => {
  const catalogue = {
    'anilist:30013': { key: 'anilist:30013', type: 'MANGA', title: 'One Piece', chapterCount: 1000, status: 'RELEASING' },
    'anilist:99': { key: 'anilist:99', type: 'MANGA', title: 'Reading queue', chapterCount: 85, status: 'FINISHED' },
  };
  const result = analyze(mangaEntries, {}, true, { catalogue });
  assert.equal(result.chaptersRead, 310);
  assert.equal(result.completedManga, 2);
  assert.equal(result.groups.find(group => group.name === 'Naruto').chapters, 200);
  assert.deepEqual(result.genres.Action, { count: 2, mangaTitles: 2, chapters: 235, minutes: 0 });
  assert.equal(result.years['2026'].chapters, 200);
  assert.equal(result.rated, 1);
  assert.equal(result.undatedCompleted, 1);
  assert.equal(result.missingAnimeTime + result.missingVnTime + result.minutes + result.episodes, 0);
  assert.equal(result.times['manga:30013'].chapterTotal, 0);
  assert.equal(result.times['manga:99'].chapterTotal, 85);
  assert.equal(result.times['manga:99'].sourceUrl, 'https://anilist.co/manga/99');
  assert.deepEqual(remainingManga([...entries, ...mangaEntries], catalogue), { chapters: 62, unknown: 1 });
});
const dashboardSource = await readFile(new URL('../features/Analytics.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('Analytics.tsx', dashboardSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const declarations = tree.statements.filter(ts.isImportDeclaration).length;
const body = tree.statements.slice(declarations).map(n => n.getText(tree).replace(/^export /, '')).join('\n');
function render(tab, format = 'all', data = entries, { editableGroups = true, preferences, selectedInsight, spotlight } = {}) {
  let index = 0;
  const state = { 1: tab, ...(format ? { 3: format } : {}), ...(selectedInsight ? { 9: selectedInsight } : {}), ...(spotlight ? { 11: spotlight } : {}) };
  const iconBindings = Object.fromEntries(dashboardSource.match(/import \{([^}]+)\} from 'lucide-react'/)[1].split(',').map(name => name.trim()).map(name => [name, icons[name]]));
  const binding = { TastePanel: () => React.createElement('div', null, 'Across media'), React, ...helpers, ...iconBindings, useFranchiseCatalogue: () => ({ catalogue: {}, state: { loading: false, done: 0, total: data.length }, retry() {} }), useEffect() {}, useMemo: callback => callback(), useState: initial => [Object.hasOwn(state, index) ? state[index++] : (index++, typeof initial === 'function' ? initial() : initial), () => {}], localStorage: { getItem: key => key === 'anilog:stats-view:test' ? JSON.stringify(preferences) : '{}' } };
  const js = compile(body).replace(/export \{\};?/, '');
  const Dashboard = new Function(...Object.keys(binding), `${js}\nreturn AnalyticsDashboard;`)(...Object.values(binding));
  return renderToStaticMarkup(React.createElement(Dashboard, { entries: data, userId: 'test', editableGroups, onSelect() {} }));
}
test('all analytics tabs render real fixture and empty states without invalid numbers', () => {
  for (const tab of ['overview', 'franchises', 'timeline', 'insights', 'taste']) for (const data of [entries, []]) {
    const html = render(tab, 'all', data); assert.ok(!/NaN|Infinity/.test(html)); assert.match(html, /Counting &amp; estimates/);
  }
  assert.match(render('overview'), /stats-score-chart/);
  assert.match(render('overview'), /stats-status-ribbon/);
  assert.match(render('overview'), /stats-time-tile/);
  assert.match(render('overview'), /class="stats-media"/);
  assert.match(render('franchises'), /Edit group for Story/);
  assert.match(render('overview'), /Library highlights/);
  assert.doesNotMatch(render('overview'), /Time Lab|Time by genre|Runtime audit/);
  assert.match(render('timeline'), /Completion year/);
  assert.match(render('timeline'), /datetime="2026-11-01"/i);
});
test('saved Stats preferences are opt-in and own-account only', () => {
  const preferences = { remember: true, format: 'manga', repeats: true };
  const owner = render('overview', null, entries, { preferences });
  assert.match(owner, /value="manga" selected="">Manga/);
  assert.match(owner, /type="checkbox" checked=""\s*\/?>Include logged anime rewatches/);
  const visitor = render('overview', null, entries, { preferences, editableGroups: false });
  assert.match(visitor, /value="all" selected="">All media/);
  assert.doesNotMatch(visitor, /Remember Stats preferences|type="checkbox" checked=""/);
  assert.doesNotMatch(render('franchises', 'all', entries, { editableGroups: false }), /Edit group for/);
});
test('shared Stats dashboard shows manga progress throughout personal and public views', () => {
  for (const editableGroups of [false, true]) {
    const options = { editableGroups };
    const overview = render('overview', 'all', [...entries, ...mangaEntries], options);
    assert.match(overview, /Completed manga/);
    assert.match(overview, /Chapters read/);
    assert.match(overview, /Most time by universe/);
    assert.doesNotMatch(overview, /Most chapters by universe/);
    assert.match(overview, /Library highlights/);
    const manga = render('overview', 'manga', mangaEntries, options);
    assert.match(manga, /Reading by universe/);
    assert.match(manga, /Library insights/);
    assert.doesNotMatch(manga, /Known time|Completed anime<\/dt>/);
    const franchises = render('franchises', 'manga', mangaEntries, options);
    assert.match(franchises, /value="chapters" selected="">Chapters read/);
    assert.match(franchises, /200 chapters read/);
    assert.match(render('timeline', 'manga', mangaEntries, options), /<time dateTime="2026-11-01">|200 chapters read/i);
    assert.match(render('insights', 'manga', mangaEntries, options), /Unrated completions/);
  }
});
test('the overview time ranking shows hours, while the manga filter ranks chapters', () => {
  const data = [
    { id: 'anilist:20', title: 'Naruto', status: 'watching', watchedEpisodes: 6, durationMinutes: 20 },
    mangaEntries[0],
    { ...mangaEntries[1], watchedEpisodes: 950 },
  ];
  const overview = render('overview', 'all', data);
  assert.equal((overview.match(/class="stats-time-grid"/g) || []).length, 1);
  assert.match(overview, /class="stats-time-tile" aria-label="Naruto, 2h\. Explore titles"/);
  assert.doesNotMatch(overview, /chapters\. Explore titles/);
  const series = render('overview', 'all', data, { preferences: { remember: true, grouping: 'franchise' } });
  assert.match(series, /Most time by series/);
  assert.match(render('overview', 'all', data.slice(1)), /No known time for this selection/);
  const mangaOnly = render('overview', 'manga', data);
  assert.match(mangaOnly, /Reading by universe/);
  assert.ok(mangaOnly.indexOf('950 chapters. Explore titles') < mangaOnly.indexOf('200 chapters. Explore titles'));
});

test('insight shelves rank real saved progress and skip open-ended or unstarted titles', () => {
  const data = [
    { id: 'a', title: 'Near finish anime', status: 'watching', watchedEpisodes: 9, totalEpisodes: 10 },
    { id: 'v12', title: 'Near finish VN', status: 'reading', watchedEpisodes: 95 },
    { id: 'manga:17', title: 'Open manga', status: 'reading', watchedEpisodes: 80 },
    { id: '18', title: 'Planned title', status: 'planned', watchedEpisodes: 8, totalEpisodes: 10 },
  ];
  const html = render('insights', 'all', data, { selectedInsight: 'finish' });
  assert.match(html, /90% complete/);
  assert.match(html, /95% complete/);
  assert.ok(html.indexOf('Near finish VN') < html.indexOf('Near finish anime'));
  assert.doesNotMatch(html, /Open manga|Planned title/);
});

const tasteEntry = (id, score, genres, extras) => ({ id, title: id, status: 'completed', score, genres, ...extras });

test('taste compares genres within media and ignores under-sampled comparisons', () => {
  const data = [
    ...Array.from({ length: 4 }, (_, i) => tasteEntry(`anime:${i}`, 8.5, ['Drama', ' drama '])),
    ...Array.from({ length: 3 }, (_, i) => tasteEntry(`other:${i}`, 8.5, ['Adventure'])),
    tasteEntry('missing-genres', 1, []),
    ...Array.from({ length: 4 }, (_, i) => tasteEntry(`manga:${100 + i}`, i === 0 ? 4 : 5, i === 0 ? ['Drama'] : ['Adventure'])),
    tasteEntry('v12', 10, ['Drama']),
    tasteEntry('v13', 12, ['Drama'], { status: 'planning' }),
  ];
  const { media, genres } = analyzeTaste(data, 'all');
  assert.deepEqual(media.map(({ mean, rated }) => [mean, rated]), [[7.5625, 8], [4.75, 4], [10, 1]]);
  const drama = genres.find(genre => genre.key === 'drama');
  assert.equal(drama.score.titles.length, 5);
  assert.equal(drama.score.otherCount, 6);
  assert.ok(Math.abs(drama.score.delta + .2) < 1e-10, 'the expected score is weighted by the same media mix');
  assert.equal(analyzeTaste(data, 'vn').genres[0].score, null);
});

test('genre drop rates use decided titles and favorites match exact pinned IDs', () => {
  const data = [
    ...Array.from({ length: 4 }, (_, i) => tasteEntry(`anilist:${120 + i}`, i ? 7 : 8, ['Mystery'], { status: i < 2 ? 'dropped' : 'completed' })),
    ...Array.from({ length: 4 }, (_, i) => tasteEntry(`anilist:${124 + i}`, 6, ['Action'])),
    tasteEntry('anilist:160', 0, ['Mystery'], { status: 'watching' }),
    tasteEntry('anilist:161', 0, ['Mystery'], { status: 'planned' }),
  ];
  const pins = { anime: [{ id: 'anilist:120' }, { id: 'anilist:123' }], vn: [], characters: [] };
  const mystery = analyzeTaste(data, 'all', pins).genres.find(genre => genre.key === 'mystery');
  assert.equal(mystery.drop.actual, .5);
  assert.equal(mystery.drop.baseline, 0);
  assert.equal(mystery.drop.titles.length, 4);
  assert.equal(mystery.favorite.actual, .4);
  assert.equal(mystery.favorite.titles.length, 5);
});

test('planned picks find meaningful matches, exclude started titles and stay within the media filter', () => {
  const data = [
    ...Array.from({ length: 4 }, (_, i) => tasteEntry(`anilist:${200 + i}`, 9, ['Mystery', 'Sci-Fi'], { favorite: i === 0 })),
    ...Array.from({ length: 4 }, (_, i) => tasteEntry(`anilist:${210 + i}`, 6, ['Action'], { status: i < 2 ? 'dropped' : 'completed' })),
    tasteEntry('anilist:301', 0, ['Mystery', 'Sci-Fi'], { status: 'planning' }),
    tasteEntry('anilist:302', 0, ['Action'], { status: 'planned' }),
    tasteEntry('anilist:303', 0, ['Mystery'], { status: 'planned', watchedEpisodes: 1 }),
    tasteEntry('anilist:304', 0, ['Mystery'], { status: 'planned', attributes: { status: 'NOT_YET_RELEASED' } }),
    tasteEntry('manga:330', 0, ['Mystery', 'Sci-Fi'], { status: 'planned' }),
    tasteEntry('anilist:305', 0, ['Comedy'], { status: 'planned' }),
    tasteEntry('anilist:306', 0, ['Mystery', 'Sci-Fi', 'Action'], { status: 'planned' }),
  ];
  const appearances = { 'anilist:80': ['anilist:305', 'anilist:303'] };
  const picks = plannedTastePicks(analyzeTaste(data, 'all'), appearances);
  assert.deepEqual(picks.map(({ entry }) => entry.id), ['anilist:301', 'anilist:306', 'anilist:305']);
  assert.equal(picks[0].strongest.score.delta, 3);
  assert.equal(picks[0].favorite.entry.id, 'anilist:200');
  assert.equal(picks[1].risk.drop.delta, .5);
  assert.deepEqual(picks[2].characters, ['anilist:80']);
  assert.deepEqual(plannedTastePicks(analyzeTaste(data, 'manga'), appearances), []);
});
test('matched adaptations require a direct credited pair and count a duplicate provider entry once', () => {
  const anime = tasteEntry('anilist:20', 7.5, [], { title: 'Naruto' });
  const manga = tasteEntry('manga:30011', 9, [], { title: 'Naruto' });
  const data = [
    anime, manga, { ...anime, id: 'kitsu:20', anilistId: 20 },
    tasteEntry('anilist:1735', 8, [], { title: 'Naruto Shippuden' }),
    tasteEntry('v2002', 9.5, [], { title: 'STEINS;GATE' }),
    tasteEntry('anilist:9253', 8, [], { title: 'STEINS;GATE' }),
    tasteEntry('manga:9', 6, []),
  ];
  const catalogue = {
    'anilist:20': { key: 'anilist:20', title: 'Naruto', relations: [{ key: 'anilist:30011', type: 'SOURCE' }, { key: 'anilist:9', type: 'SOURCE', official: false }] },
    'anilist:30011': { key: 'anilist:30011', title: 'Naruto', relations: [{ key: 'anilist:20', type: 'ADAPTATION' }, { key: 'anilist:1735', type: 'SEQUEL' }] },
  };
  const { memberships } = tasteFranchises(data, catalogue);
  const all = tasteStories(data, 'all', catalogue, memberships);
  assert.deepEqual(all.adaptations.map(pair => [pair.source.entry.id, pair.adaptation.entry.id, pair.difference]), [
    ['manga:30011', 'anilist:20', -1.5], ['v2002', 'anilist:9253', -1.5],
  ]);
  const vn = tasteStories(data, 'vn', catalogue, memberships);
  assert.deepEqual(vn.adaptations.map(pair => pair.source.entry.id), ['v2002']);
});

test('character and revisit comparisons recalculate with one vote per other franchise', () => {
  const data = [
    tasteEntry('anilist:20', 6.5, [], { title: 'Naruto', repeatCount: 3 }),
    tasteEntry('anilist:1735', 7, [], { title: 'Naruto Shippuden' }),
    tasteEntry('fav-drop', 0, [], { status: 'dropped' }),
    tasteEntry('other-a', 5, [], { title: 'A' }),
    tasteEntry('other-a-2', 5, [], { title: 'A Season 2' }),
    tasteEntry('other-b', 9, [], { title: 'B' }),
    tasteEntry('other-c', 8.5, [], { title: 'C' }),
    tasteEntry('other-d', 8, [], { title: 'D' }),
  ];
  const matches = { 'anilist:17': ['anilist:20'], 'anilist:9': ['local:fav-drop'] };
  const { memberships, options } = tasteFranchises(data, {});
  assert.equal(options.find(group => group.name === 'Naruto').count, 2);
  const all = tasteStories(data, 'all', {}, memberships, matches);
  assert.equal(all.characters[0].dropped, true);
  assert.deepEqual(all.characters[1].typical, { score: 8.25, franchises: 4 });
  assert.equal(all.revisits[0].belowTypical, true);
  const without = tasteStories(data.filter(entry => memberships[entry.id].franchiseKey !== 'family:naruto'), 'all', {}, memberships, matches);
  assert.deepEqual(without.characters.map(result => result.entry.id), ['fav-drop']);
  assert.deepEqual(without.revisits, []);
});

test('franchise and timeline layout rules stay independent of catalogue filters', async () => {
  const styles = await readFile(new URL('../styles/shell.css', import.meta.url), 'utf8');
  assert.match(styles, /\.stats-franchise-heading \{ display:grid; grid-template-columns:/);
  assert.match(styles, /\.stats-year-grid \{ display:grid; grid-template-columns:/);
  assert.doesNotMatch(styles, /\.stats-franchise,\.catalogue-filter-trigger/);
  assert.match(render('timeline'), /stats-settings-panel/);
});
