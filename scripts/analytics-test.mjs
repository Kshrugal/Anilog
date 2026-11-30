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
const { analyzeTaste } = await import(`data:text/javascript;base64,${Buffer.from(tasteSource).toString('base64')}`);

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
  const binding = { TastePanel: () => React.createElement('div', null, 'Taste profile'), React, ...helpers, ...iconBindings, useFranchiseCatalogue: () => ({ catalogue: {}, state: { loading: false, done: 0, total: data.length }, retry() {} }), useEffect() {}, useMemo: callback => callback(), useState: initial => [Object.hasOwn(state, index) ? state[index++] : (index++, typeof initial === 'function' ? initial() : initial), () => {}], localStorage: { getItem: key => key === 'anilog:stats-view:test' ? JSON.stringify(preferences) : '{}' } };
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

test('taste separates medium averages, explicit favorites, ratings, and drops', () => {
  const data = [
    { id: 'anilist:20', title: 'Pinned show', status: 'completed', score: 7.5, genres: ['Drama', 'Drama'] },
    { id: 'anilist:21', title: 'Rated show', status: 'watching', score: 8.5, genres: ['Drama'] },
    { id: 'manga:30', title: 'Dropped manga', status: 'dropped', score: 4, genres: ['Comedy'] },
    { id: 'manga:31', title: 'Unrated drop', status: 'dropped', score: 0, genres: ['Comedy'] },
    { id: 'v12', title: 'Pinned novel', status: 'reading', score: 6, genres: ['Mystery'] },
    { id: 'v13', title: 'Invalid score', status: 'planned', score: 12 },
  ];
  const pins = { anime: [{ id: 'anilist:20' }], vn: [{ id: 'vndb:v12' }], characters: [] };
  const all = analyzeTaste(data, 'all', pins);
  assert.deepEqual(all.media.map(({ mean, rated, started, dropped }) => [mean, rated, started, dropped]), [[8, 2, 2, 0], [4, 1, 2, 2], [6, 1, 1, 0]]);
  assert.deepEqual(all.affinities.map(row => [row.name, row.liked.length]), [['Drama', 2]]);
  assert.deepEqual(all.dropPatterns.map(row => [row.name, row.dropped.length]), [['Comedy', 2]]);
  assert.deepEqual(all.picks.map(entry => entry.title), ['Pinned show', 'Pinned novel']);
  assert.deepEqual(analyzeTaste(data, 'manga', pins).low.map(entry => entry.title), ['Dropped manga']);
});

test('franchise and timeline layout rules stay independent of catalogue filters', async () => {
  const styles = await readFile(new URL('../styles/shell.css', import.meta.url), 'utf8');
  assert.match(styles, /\.stats-franchise-heading \{ display:grid; grid-template-columns:/);
  assert.match(styles, /\.stats-year-grid \{ display:grid; grid-template-columns:/);
  assert.doesNotMatch(styles, /\.stats-franchise,\.catalogue-filter-trigger/);
  assert.match(render('timeline'), /stats-settings-panel/);
});
