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
const fillerUrl = `data:text/javascript;base64,${Buffer.from(compile(await readFile(new URL('../services/anime-filler.ts', import.meta.url), 'utf8'))).toString('base64')}`;
const analyticsSource = compile(source).replace("from './franchises'", `from '${franchiseUrl}'`).replace("from './anime-filler'", `from '${fillerUrl}'`);
const analyticsUrl = `data:text/javascript;base64,${Buffer.from(analyticsSource).toString('base64')}`;
const helpers = await import(analyticsUrl);
const insightSource = await readFile(new URL('../services/stats-insights.ts', import.meta.url), 'utf8');
const insights = await import(`data:text/javascript;base64,${Buffer.from(compile(insightSource).replace("from './analytics'", `from '${analyticsUrl}'`)).toString('base64')}`);
const { analyze, timeFor, suggestedGroup } = helpers;
const entries = [
  { id: '1', title: 'Story', status: 'completed', totalEpisodes: '12', watchedEpisodes: '99', durationMinutes: 20, score: 8.5, completedAt: '2026-11-01', repeatCount: 2 },
  { id: '2', title: 'Story Season 2', status: 'completed', totalEpisodes: 12, score: 9.4 },
  { id: '3', title: '星', status: 'completed', watchedEpisodes: 3, score: '10', completedAt: '2026-02-31' },
  { id: '4', title: '夜', status: 'on_hold', watchedEpisodes: 3, totalEpisodes: 2 },
  { id: 'v1', title: 'Novel', status: 'reading', watchedEpisodes: 80, vnPlaytimeHours: '5' },
  { id: 'v2', title: 'Other Novel', status: 'completed', watchedEpisodes: 100 },
  { id: '5', title: 'Future', status: 'planning', totalEpisodes: 12, watchedEpisodes: 0 },
];
test('game backlog separates saved plans and paused games and counts completion among started games', () => {
  const game = (id, status, playtimeMinutes = 0) => ({ id: `game:${id}`, status, playtimeMinutes });
  const unplayed = game('planned', 'planned');
  const played = game('return', 'planned', 25);
  const paused = game('paused', 'paused', 150);
  const result = helpers.gameBacklog([...entries, unplayed, played, paused, game('complete', 'completed'), game('active', 'playing')]);
  assert.deepEqual(result, { planned: [unplayed, played], paused: [paused], started: 4, completed: 1 });
});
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
test('empty analytics stay finite', () => {
  const empty = analyze([]); assert.equal(empty.mean, 0); assert.equal(empty.median, 0); assert.equal(empty.minutes, 0);
});
test('manga context cannot inflate completed anime, episode counts, or anime queue time', () => {
  const manga = { id: 'anilist:30012', title: 'Bleach', mediaType: 'manga', status: 'completed', watchedEpisodes: 700, totalEpisodes: 700 };
  const result = analyze([manga]);
  assert.equal(result.completedAnime, 0); assert.equal(result.completedManga, 1); assert.equal(result.episodes, 0); assert.equal(result.minutes, 0);
  assert.equal(result.chaptersRead, 700);
});
const dashboardSource = await readFile(new URL('../features/Analytics.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('Analytics.tsx', dashboardSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const declarations = tree.statements.filter(ts.isImportDeclaration).length;
const body = tree.statements.slice(declarations).map(n => n.getText(tree).replace(/^export /, '')).join('\n');
const insightUI = await readFile(new URL('../features/StatsInsights.tsx', import.meta.url), 'utf8');
const insightTree = ts.createSourceFile('StatsInsights.tsx', insightUI, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const insightBody = insightTree.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(insightTree).replace(/^export /, '')).join('\n');
const insightBindings = { React, ...helpers, ...insights, ArrowUpRight: icons.ArrowUpRight, Star: icons.Star, useMemo: React.useMemo, useState: React.useState };
const insightViews = new Function(...Object.keys(insightBindings), `${compile(insightBody)}\nreturn {StatsRatings};`)(...Object.values(insightBindings));
const asModule = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const journalUrl = asModule(compile(await readFile(new URL('../services/vn-journal.ts',import.meta.url),'utf8')));
const historyLogic = await import(asModule(compile(await readFile(new URL('../services/stats-history.ts',import.meta.url),'utf8'))
  .replace("from './analytics'", "from '"+analyticsUrl+"'").replace("from './franchises'", "from '"+franchiseUrl+"'").replace("from './vn-journal'", "from '"+journalUrl+"'")));
const historyUI = await readFile(new URL('../features/StatsHistory.tsx',import.meta.url),'utf8');
const historyBindings = { React, ...helpers, ...historyLogic, useEffect:React.useEffect, useState:React.useState, useMemo:React.useMemo };
const historyViews = new Function(...Object.keys(historyBindings),compile(historyUI.replace(/^import .*$/gm,'').replace(/^export /gm,''))+'\nreturn { StatsTimeline, StatsPatterns };')(...Object.values(historyBindings));
function render(tab, format = 'all', data = entries, { editableGroups = true, preferences } = {}) {
  let index = 0;
  const state = { 1: tab, ...(format ? { 3: format } : {}) };
  const iconBindings = Object.fromEntries(dashboardSource.match(/import \{([^}]+)\} from 'lucide-react'/)[1].split(',').map(name => name.trim()).map(name => [name, icons[name]]));
  const binding = { React, ...insights, FranchiseMap: ({groups})=>React.createElement("div",{"data-franchise-map":groups.length}), ...helpers, ...iconBindings, useFranchiseCatalogue: () => ({ catalogue: {}, state: { loading: false, done: 0, total: data.length }, retry() {} }), useEffect() {}, useMemo: callback => callback(), useState: initial => [Object.hasOwn(state, index) ? state[index++] : (index++, typeof initial === 'function' ? initial() : initial), () => {}], localStorage: { getItem: key => key === 'anilog:stats-view:test' ? JSON.stringify(preferences) : '{}' } };
  const js = compile(body).replace(/export \{\};?/, '');
  Object.assign(binding, insightViews, historyViews);
  const Dashboard = new Function(...Object.keys(binding), `${js}\nreturn AnalyticsDashboard;`)(...Object.values(binding));
  return renderToStaticMarkup(React.createElement(Dashboard, { entries: data, userId: 'test', editableGroups, onSelect() {} }));
}
test('all analytics tabs render real fixture and empty states without invalid numbers', () => {
  for (const tab of ['overview', 'ratings', 'franchises', 'timeline', 'patterns']) for (const data of [entries, []]) {
    const html = render(tab, 'all', data); assert.ok(!/NaN|Infinity/.test(html)); assert.match(html, /Counting &amp; estimates/);
  }
  assert.match(render('overview'), /stats-score-chart/);
  assert.match(render('overview'), /stats-status-ribbon/);
  for (const tab of ['overview','franchises']) assert.match(render(tab), /data-franchise-map/);
  assert.match(render('overview'), /class="stats-media"/);
  assert.match(render('franchises'), /Edit group for Story/);
  assert.match(render('timeline'), /Completion year/);
  assert.match(render('timeline'), /datetime="2026-11-01"/i);
});
test('removed stats tabs have no navigation links and rating shelves remain available', () => {
  const html = render('ratings');
  assert.match(html, /Unrated finishes/);
  assert.doesNotMatch(html, /Highlights|Time Lab|Runtimes|Runtime audit/);
  assert.equal(insights.ratingBreakdown(entries).find(row => row.media === 'Visual novels').unratedCompleted, 1);
});
test('saved Stats preferences are opt-in and own-account only', () => {
  const preferences = { remember: true, format: 'manga', daily: 75, repeats: true };
  const owner = render('overview', null, entries, { preferences });
  assert.match(owner, /Rewatches included/);
  const visitor = render('overview', null, entries, { preferences, editableGroups: false });
  assert.doesNotMatch(visitor, /Remember my Stats preferences|Rewatches included/);
  assert.doesNotMatch(render('franchises', 'all', entries, { editableGroups: false }), /Edit group for/);
});


test('game time is exact and rolls into TYPE-MOON without affecting anime totals', () => {
  const anime = { id: 'anilist:10087', title: 'Fate/Zero', status: 'completed', totalEpisodes: 12, durationMinutes: 24 };
  const vn = { id: 'v11', title: 'Fate/stay night', mediaType: 'vn', status: 'completed', vnPlaytimeHours: 10 };
  const game = { id: 'game:steam:1902690', title: 'Fate/Samurai Remnant', mediaType: 'game', franchise: 'Fate', universe: 'TYPE-MOON',
    status: 'completed', completedAt: '2026-12-01', playtimeMinutes: 125, score: 8.5, repeatCount: 2, watchedEpisodes: 500 };
  const replay = { id: 'game:steam:1372280', title: 'MELTY BLOOD: TYPE LUMINA', mediaType: 'game', franchise: 'MELTY BLOOD', universe: 'TYPE-MOON', status: 'replaying', playtimeMinutes: 45 };
  const manual = { id: 'game:custom:123', title: 'Fate/Zero Part 2', mediaType: 'game', status: 'completed', playtimeMinutes: -10 };
  const result = analyze([anime, vn, game, replay, manual], {}, true);
  const group = result.groups.find(group => group.name === 'TYPE-MOON');
  assert.equal(group.minutes, 12 * 24 + 600 + 170);
  assert.deepEqual(group.minutesByMedia, { anime: 288, vn: 600, game: 170 });
  assert.equal(result.gameMinutes, 170);
  assert.equal(result.completedAnime, 1);
  assert.equal(result.episodes, 12);
  assert.equal(result.completedGames, 2);
  assert.equal(result.missingGameTime, 1);
  assert.equal(result.statuses.watching, 1);
  assert.equal(result.years['2026'].minutes, 125);
  assert.equal(result.undatedCompleted, 3);
  assert.equal(result.memberships[manual.id].universe, manual.title);
  assert.equal(result.memberships[game.id].franchise, 'Fate');
  assert.equal(result.memberships[game.id].franchiseKey, result.memberships[vn.id].franchiseKey);
  assert.equal(result.memberships[replay.id].franchise, 'Tsukihime');
  assert.equal(insights.ratingBreakdown([game])[0].media, 'Games');
  assert.equal(insights.ratingBreakdown([game])[0].mean, 8.5);
});

test('a saved game completion date requires a real calendar date', () => {
  assert.equal(helpers.validCompletionDate('2024-02-29'), true);
  assert.equal(helpers.validCompletionDate('2025-02-29'), false);
  assert.equal(helpers.validCompletionDate('0000-01-01'), false);
});

test('hidden games leave every stats view and only owners get restore controls', () => {
  const hidden = { id: 'game:steam:123', title: 'Private game', hiddenFromStats: true,
    mediaType: 'game', status: 'completed', score: 10, playtimeMinutes: 1000, completedAt: '2025-04-01' };
  assert.deepEqual(analyze([...entries, hidden]), analyze(entries));
  for (const tab of ['overview', 'ratings', 'timeline', 'franchises', 'patterns']) {
    assert.doesNotMatch(render(tab, 'game', [hidden], { editableGroups: false }), /Private game|Restore|Hide from Stats/);
  }
  assert.match(render('franchises', 'all', [hidden]), /Restore/);
});

test('custom games join existing series across formats without a duplicate ranking', () => {
  const game = { id: 'game:steam:777', title: 'An unrelated display title', mediaType: 'game', franchiseName: 'naruto', playtimeMinutes: 35 };
  const show = { id: 'anilist:20', title: 'Naruto', durationMinutes: 24, watchedEpisodes: 2, status: 'watching' };
  for (const grouping of ['franchise', 'universe']) {
    const result = analyze([game, show], {}, false, { grouping });
    assert.equal(result.groups.length, 1);
    assert.equal(result.groups[0].minutes, 83);
    assert.equal(result.groups[0].name, 'Naruto');
  }
  assert.equal(analyze([{ ...game, franchiseName: '' }, show]).groups.length, 2);
});

test('game browsing is alphabetical while search keeps title and franchise matches', async () => {
  const url = code => 'data:text/javascript;base64,' + Buffer.from(compile(code)).toString('base64');
  const search = url(await readFile(new URL('../services/title-search.ts', import.meta.url), 'utf8'));
  const catalogue = await readFile(new URL('../services/game-catalogue.ts', import.meta.url), 'utf8');
  const { gameCatalogue, searchGames } = await import(url(catalogue.replace('./title-search', search)));
  const titles = gameCatalogue.map(item => item.title);
  assert.deepEqual(titles, [...titles].sort(new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare));
  assert.ok(searchGames('Persona').length >= 3);
  assert.ok(searchGames('FGO').some(game => game.title === 'Fate/Grand Order'));
});

test('Metro releases count each saved log once, respecting hidden and custom assignments', () => {
  const games = ['Metro 2033 Redux', 'Metro Exodus', 'Metro Exodus Enhanced Edition'].map((title, i) =>
    ({ title, id: 'game:steam:' + (i + 1), mediaType: 'game', playtimeMinutes: [702, 966, 1956][i] }));
  for (const grouping of ['franchise', 'universe']) {
    const stats = analyze(games, {}, false, { grouping });
    assert.deepEqual(stats.groups.map(g => [g.name, g.minutes]), [['Metro', 3624]]);
    const changed = analyze([games[0], { ...games[1], hiddenFromStats: true }, { ...games[2], franchiseName: 'Other' }], {}, false, { grouping });
    assert.deepEqual(changed.groups.map(g => [g.name, g.minutes]), [['Metro', 702], ['Other', 1956]]);
  }
});

test('linked Steam VNs use the same single total for owners and visitors', () => {
  const vn = { id: 'v21905', title: 'Example', status: 'completed', mediaType: 'vn', vnPlaytimeHours: 79 / 60 };
  const duplicate = { id: 'game:steam:698780', title: 'Example', mediaType: 'game', playtimeMinutes: 130, hiddenFromStats: true, linkedVnId: vn.id };
  for (const grouping of ['franchise', 'universe']) {
    const visitor = analyze([vn], {}, false, { grouping });
    const owner = analyze([{ ...vn, vnJournal: { baselineMinutes: 130 } }, duplicate], {}, false, { grouping });
    for (const stats of [owner, visitor]) {
      assert.equal(stats.minutes, 79);
      assert.equal(stats.gameMinutes, 0);
      assert.equal(stats.completedVns, 1);
      assert.equal(stats.groups.length, 1);
      assert.equal(stats.groups[0].entries.length, 1);
    }
  }
});

const explorerCode = compile(await readFile(new URL('../services/franchise-explorer.ts', import.meta.url), 'utf8'))
  .replace("from './analytics'", `from '${analyticsUrl}'`).replace("from './franchises'", `from '${franchiseUrl}'`);
const explorer = await import('data:text/javascript;base64,' + Buffer.from(explorerCode).toString('base64'));
const { exploreGroup, mapGroups, franchiseHistory, timeOrigin }=explorer;

test('explorer uses saved identities, reversible links and only confirmed catalogue discoveries', () => {
  const catalogue = Object.fromEntries(Array.from({ length: 7 }, (_,i) => {
    const key = 'anilist:' + (i+1);
    return [key, { key, title: 'Story ' + (i+1), year: 2000+i }];
  }));
  catalogue['anilist:1'].aliases = ['kitsu:55'];
  catalogue['anilist:1'].relations = ['SEQUEL','ADAPTATION','PREQUEL','OTHER','SIDE_STORY','PARENT'].map((type,i) =>
    ({ type, key:'anilist:'+(i+2), official:i!==4 }));
  catalogue['anilist:3'].type = 'MANGA';
  const library = [
    { id:'55', title:'Story 1', score:8.5 }, { id:'anilist:2', title:'Story 2', score:12 },
    { id:'anilist:4', title:'Hidden', hiddenFromStats:true }, { id:'anilist:7', title:'Moved', franchiseName:'Other' }
  ];
  const stats = analyze(library,{},false,{catalogue});
  const group = stats.groups.find(g=>g.entries.some(e=>e.id==='55'));
  const { rows, rated, related } = exploreGroup(group,catalogue,library);
  assert.equal(rows.length,2);
  assert.equal(rows[0].year,2000);
  assert.equal(rows[1].edges[0].label,'Prequel');
  assert.equal(rows[1].edges[0].entry.id,'55');
  assert.deepEqual(related.map(r=>r.url),['https://anilist.co/manga/3']);
  assert.deepEqual(rated.map(r=>r.score),[8.5]);
});

test('map shares stats time across media and filters by valid finish year without changing totals', () => {
  const library = [...entries, { id:'game:steam:45', title:'Game', playtimeMinutes:90, status:'completed', completedAt:'2026-09-09', score:7.5 }]
    .map(e=>({...e, franchiseName:'Together'}));
  const { groups, times, minutes } = analyze(library, {}, true);
  assert.equal(mapGroups(groups,times,'','time')[0].value,minutes);
  assert.equal(mapGroups(groups,times,'2026','completed')[0].value,2);
  assert.equal(mapGroups(groups,times,'2026','rating')[0].value,8);
  assert.equal(mapGroups(groups,times,'2026','time')[0].value,times['1'].minutes+90);
  assert.deepEqual(mapGroups(groups,times,'2018','time'),[]);
  assert.equal(groups[0].entries.length,library.length);
});

test('VNDB connections distinguish official sequels and same-universe titles from unofficial links', () => {
  const catalogue = {v1:{key:'v1',title:'Original',relations:[{key:'v2',type:'seq',official:true},{key:'v3',type:'set',official:true},{key:'v4',type:'seq',official:false}]}};
  for(const key of ['v2','v3','v4']) catalogue[key]={key,title:key};
  const library=[{id:'v1',title:'Original',vnPlaytimeHours:10}];
  const group=analyze(library,{},false,{catalogue}).groups[0];
  assert.deepEqual(exploreGroup(group,catalogue,library).related.map(r=>r.label),['Sequel','Same universe']);
});

test('timeline separates private events from shared dates and keeps missing dates undated', () => {
  const vn = {id:'v44', title:'Novel', status:'completed',startedAt:'2024-02-29',completedAt:'2024-03-01',
    vnJournal:{ version:1,runs:[{id:'run',sessions:[{id:'s',date:'2024-02-29',minutes:30}]}]}};
  const library = [vn,{...vn,id:'v45',title:'Secret',hiddenFromStats:true},
    {id:'2',title:'Undated',status:'completed',completedAt:'2025-02-29',updatedAt:Date.now()}];
  const observations = ['v44','v45','deleted'].map(id=>({id,day:'2024-03-01',minutes:60}));
  const owner = historyLogic.timeline(library,true,observations);
  assert.equal(owner.total,1);
  assert.deepEqual(owner.undated.map(entry=>entry.title),['Undated']);
  assert.deepEqual(owner.months.flatMap(([,rows])=>rows.map(r=>r.kind)),['Finished','Steam','Started','Session']);
  const publicData = historyLogic.timeline(library,false,observations);
  assert.deepEqual([...publicData.days.values()],[1,1]);
  assert.equal(publicData.months[0][1][0].milestone,1);
  assert.doesNotMatch(render('timeline','all',library,{editableGroups:false}),/Steam history|Reading session|Secret/);
});

test('insights pair direct adaptations once, respect hidden records and skip unknown runtimes', () => {
  const catalogue = {
    'anilist:11':{key:'anilist:11',type:'MANGA',title:'Original',year:1999,relations:[{key:'anilist:12',type:'ADAPTATION'}]},
    'anilist:12':{key:'anilist:12',title:'Show',year:2001,averageScore:70,popularity:5000,relations:[{key:'anilist:11',type:'SOURCE'}]},
  };
  const library = [
    {id:'manga:11',title:'Original',score:7,status:'completed'},
    {id:'anilist:12',title:'Show',score:8.5,status:'completed',startedAt:'2024-02-28',completedAt:'2024-03-01'},
    {id:'1',title:'Later',status:'planned',durationMinutes:20,totalEpisodes:8,watchedEpisodes:2},
    {id:'2',title:'Unknown',status:'planned'},
    {id:'3',title:'Hidden',status:'planned',durationMinutes:30,totalEpisodes:40,hiddenFromStats:true}
  ];
  const result = historyLogic.patterns(library,analyze(library,{},false,{catalogue}),catalogue);
  assert.equal(result.pairs.length,1);
  assert.equal(result.pairs[0][0].title,'Original');
  assert.deepEqual(result.eras.map(([era])=>era),[2000,1990]);
  assert.equal(result.gems[0].gap,1.5);
  assert.equal(result.spans[0].days,3);
  assert.deepEqual([result.plans,result.estimated,result.backlog],[2,1,120]);
});

const wrappedLogic = new Function('analyticsMedia','entryId','statusOf','validCompletionDate','mean','rating','timeline',
  compile((await readFile(new URL('../services/wrapped.ts',import.meta.url),'utf8')).replace(/^import .*$/gm,'').replace(/^export /gm,''))+
  '\nreturn {priorPeriod,cutoff,datedLibrary,recap};')(helpers.analyticsMedia,helpers.entryId,helpers.statusOf,helpers.validCompletionDate,historyLogic.mean,historyLogic.rating,historyLogic.timeline);

test('Wrapped compares matching calendar spans and caps leap days and shorter months',()=>{
  const {priorPeriod,cutoff}=wrappedLogic;
  assert.equal(priorPeriod('2025-01'),'2024-12');
  assert.equal(cutoff('2024','2024-02-29'),'2023-02-28');
  assert.equal(cutoff('2024-03','2024-03-31'),'2024-02-29');
  assert.equal(cutoff('2025-05','2025-05-31'),'2025-04-30');
  assert.equal(cutoff('2026-01','2026-01-01'),'2025-12-01');
  assert.match(render('overview'),/Wrapped/);
  assert.doesNotMatch(render('overview','all',entries,{editableGroups:false}),/Wrapped/);
});

test('Wrapped keeps sync increases separate from sessions and omits future, undated, linked and hidden finishes',()=>{
  const today='2024-03-05';
  const novel={id:'v3',title:'Novel',status:'completed',favorite:true,score:8.5,startedAt:'2024-02-29',completedAt:'2024-03-01',
    vnJournal:{version:1,runs:[{id:'run',sessions:[{id:'s',date:'2024-02-29',minutes:25}]}]}};
  const game={id:'game:steam:1',title:'Game',status:'completed',playtimeMinutes:5500,completedAt:'2024-03-02'};
  const library=[novel,game,{...game,id:'game:steam:2',linkedVnId:'v3'},{...game,id:'hidden',hiddenFromStats:true},
    {...game,id:'future',completedAt:'2024-04-05'},{...game,id:'missing',completedAt:'2023-02-29'},
    {...game,id:'earlier',completedAt:'2023-03-04'},{...game,id:'later',completedAt:'2023-03-06'}];
  const history=[game.id,'hidden','v3','deleted'].map(id=>({id,minutes:30,day:'2024-03-03'}));
  const {events,missing}=wrappedLogic.datedLibrary(library,history,today);
  const result=wrappedLogic.recap(events,'2024',today,analyze(library));
  assert.equal(missing,1);
  assert.equal(result.now.finished.length,2);
  assert.equal(result.before.finished.length,1);
  assert.equal(result.now.starts,1);
  assert.equal(result.now.days,3);
  assert.equal(result.now.streak,3);
  assert.equal(result.now.peak[0],'2024-02-29');
  assert.equal(result.now.best.month,'2024-03');
  assert.equal(result.now.average,8.5);
  assert.equal(result.now.steamMinutes,60);
  assert.equal(result.now.sessionMinutes,25);
  assert.equal(result.discovery,novel);
  assert.equal(result.biggest,game);
  assert.equal(result.total,4);
  assert.equal(result.next,10);
  assert.equal(wrappedLogic.recap(events,'2024-01',today,analyze(library)).now.activity,0);
});

test('Wrapped awards dated milestones once, carries progress forward and honors custom groups',()=>{
  const library=Array.from({length:26},(_,i)=>({id:String(i+1),status:'completed',title:'Film '+i,
    franchiseName:'Collection',durationMinutes:90,totalEpisodes:1,completedAt:i<9?'2023-12-30':'2024-01-01'}));
  const {events}=wrappedLogic.datedLibrary(library,[],'2024-12-31');
  const result=wrappedLogic.recap(events,'2024-01','2024-12-31',analyze(library));
  assert.deepEqual(result.milestones.map(e=>e.milestone),[10,25]);
  assert.equal(result.next,50);
  assert.equal(result.groups[0].group.name,'Collection');
  assert.equal(result.groups[0].time,17*90);
  assert.equal(result.now.rated,0);
  assert.equal(result.now.best,undefined);
});

test('verified copies count once across time, scores, groups, timeline and Wrapped', () => {
  const old = {id:'71', title:'Skyline',status:'completed',completedAt:'2024-03-01',score:4,updatedAt:1,totalEpisodes:12,durationMinutes:24};
  const current = {...old,id:'anilist:60122',title:'Skyline',score:8.5,updatedAt:2,completedAt:'2026-03-01'};
  const catalogue = {'anilist:60122':{key:current.id,type:'ANIME',title:current.title,aliases:['kitsu:71']}};
  for (const rows of [[old,current],[current,old]]) {
    const data=analyze(rows,{},false,{catalogue});
    assert.deepEqual(data.entries,[current]);
    assert.deepEqual([data.completedAnime,data.episodes,data.minutes,data.mean,data.rated],[1,12,288,8.5,1]);
    assert.equal(data.groups[0].minutes,288);
    assert.deepEqual(Object.keys(data.years),['2026']);
    assert.equal(wrappedLogic.datedLibrary(data.entries,[],'2026-12-31').events.length,1);
    assert.equal(data.statuses.completed,1);
  }
  const mixed=analyze([old,{...current,mediaType:'manga',id:'manga:60122',readingTimeHours:1.25}],{},false,{catalogue});
  assert.equal(mixed.minutes,363);
  assert.equal(mixed.completedManga,1);
  assert.equal(mixed.duplicates.length,0);
  assert.equal(analyze([old,{...current,hiddenFromStats:true}],{},false,{catalogue}).mean,4);
  assert.equal(analyze([old,current],{},false,{catalogue:{...catalogue,'anilist:7':{key:'anilist:7',title:'Other',aliases:['kitsu:71']}}}).rated,2);
  assert.equal(analyze([{...old,anilistId:60122},current]).minutes,288);
  assert.equal(analyze([{...old,anilistId:60122}, {...current,repeatCount:1,skippedAnimeFiller:'1–2',skipFillerOnRewatches:true}],{},true).minutes,480);
});

test('ambiguous copies stay separate and review controls stay private',()=>{
  const rows=[{id:'11',title:'Lost Train',score:6},{id:'anilist:22',title:'Lost Train',score:9}];
  const stats=analyze(rows);
  assert.equal(stats.groups.length,2);
  assert.equal(stats.rated,2);
  assert.match(render('overview','all',rows), /Similar names/);
  assert.doesNotMatch(render('overview','all',rows,{editableGroups:false}),/Review catalogue matches|Hide copy/);
  const verified=[{...rows[0],anilistId:22},rows[1]];
  assert.match(render('overview','all',verified), /Same release/);
  assert.match(render('ratings','all',verified), /1 rated/);
});

test('Steam-backed VN plus a linked game and manga time contribute only their effective minutes',()=>{
  const rows=[{id:'v11',title:'Fate/stay night',vnPlaytimeHours:79/60,mediaType:'vn'},
    {id:'game:steam:101',linkedVnId:'v11',mediaType:'game',playtimeMinutes:79},
    {id:'manga:501',mediaType:'manga',title:'Fate/stay night',readingTimeHours:45/60,watchedEpisodes:30}];
  const data=analyze(rows);
  assert.equal(data.minutes,124);
  assert.equal(data.chaptersRead,30);
  assert.equal(data.groups.length,1);
  assert.deepEqual(data.groups[0].minutesByMedia,{vn:79,manga:45});
});

test('exact score bars preserve imports, tied modes, valid completion years and low outliers',()=>{
  const data=[7.5,8,7.5,8,9.3,0,11,1].map((score,i)=>({id:'anilist:'+(40+i),title:'Drama '+i,score,
    status:'completed',completedAt:i<2?'2025-12-01':i===2?'2025-02-30':'2026-10-01'}));
  const result=insights.scorePatterns(data);
  assert.equal(result.count,6);
  assert.deepEqual(result.modes,[7.5,8]);
  assert.deepEqual(result.bins.map(([value,items])=>[value,items.length]),[[1,1],[7.5,2],[8,2],[9.3,1]]);
  assert.deepEqual(result.trend.map(row=>[row.year,row.count]),[['2026',3],['2025',2]]);
  assert.equal(result.trend[1].mean,7.75);
  assert.match(render('overview','all',data),/Score 7.5: 2 titles/);
  assert.match(render('ratings','all',data),/Ratings by completion year/);
  assert.equal(insights.consistentGroups([{scores:[9,9]},{scores:[10,7,10]},{scores:[8,9,10]}]).length,1);
});

const explorerUI=await readFile(new URL('../features/FranchiseExplorer.tsx',import.meta.url),'utf8');
const fxBindings={React,...Object.fromEntries(['ArrowLeft','ArrowUpRight','GitBranch','Pencil'].map(name=>[name,icons[name]])),...helpers,...explorer,useState:React.useState,useMemo:React.useMemo,useRef:React.useRef};
const Explorer=new Function(...Object.keys(fxBindings),compile(explorerUI.replace(/^import .*$/gm,'').replace(/^export /gm,''))+';return FranchiseExplorer;')(...Object.values(fxBindings));
const mixed=[
  {id:'anilist:20',title:'Opening title',status:'completed',totalEpisodes:12,durationMinutes:24,skippedAnimeFiller:'2,4',startedAt:'2020-01-01',score:8},
  {id:'v22',title:'Next story',status:'planned',estimatedLengthMinutes:300,watchedEpisodes:20},
  {id:'game:steam:23',title:'Game',status:'playing',playtimeMinutes:200,steamPlaytime:{mode:'additional',minutes:160,manualMinutes:40},updatedAt:Date.UTC(2026,1,1)},
  {id:'manga:24',title:'Book',status:'reading',readingTimeHours:1.5,startedAt:'2021-02-01'},
  {id:'game:steam:25',title:'Duplicate',linkedVnId:'v22',playtimeMinutes:999},
  {id:'manga:26',title:'Hidden',hiddenFromStats:true,readingTimeHours:500}
].map(e=>({...e,franchiseName:'Mixed'}));
function renderExplorer(library) {
  const stats=analyze(library);
  return renderToStaticMarkup(React.createElement(Explorer,{group:stats.groups[0],stats,library,catalogue:{},context:'All media',select(){},open(){},back(){}}));
}
test('franchise detail separates estimated backlog, mixed time sources and private data',()=>{
  const stats=analyze(mixed);
  const summary=franchiseHistory(stats.groups[0],{});
  assert.equal(summary.first.title,'Opening title');
  assert.equal(summary.last.title,'Game');
  assert.equal(summary.remaining,240);
  assert.equal(stats.minutes,530);
  const html=renderExplorer(mixed);
  assert.match(html,/Steam 2h 40m \+ manual 40m/);
  assert.match(html,/2 filler skipped/);
  assert.doesNotMatch(html,/Hidden|Duplicate|NaN/);
  assert.doesNotMatch(renderExplorer(mixed.map(e=>({...e,steamPlaytime:undefined}))),/Steam/);
  const vn={id:'v22',vnPlaytimeHours:3,vnJournal:{steamPlaytime:{include:true,minutes:180,override:true}}};
  assert.equal(timeOrigin(vn,helpers.timeFor(vn)),'Steam');
  assert.equal(timeOrigin({...vn,vnJournal:undefined},helpers.timeFor(vn)),'Logged playtime');
});

test('shared universes respect hidden records, confirmed aliases and unrelated custom names',()=>{
  const a={id:'anilist:1200',title:'Story',status:'completed',durationMinutes:25,totalEpisodes:4};
  const b={...a,id:'kitsu:99',anilistId:1200,totalEpisodes:2};
  const groups=helpers.sharedUniverses([a],[b]);
  assert.equal(groups.length,1);
  assert.equal(groups[0].mine.anime,100);
  assert.equal(groups[0].theirs.anime,50);
  assert.deepEqual(helpers.sharedUniverses([a],[{...b,hiddenFromStats:true}]),[]);
  assert.deepEqual(helpers.sharedUniverses(mixed,mixed),[]);
});
