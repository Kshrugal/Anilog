import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';
import ts from 'typescript';
const compile = text => ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
const toUrl = text => `data:text/javascript;base64,${Buffer.from(compile(text)).toString('base64')}`;
const profileUrl = toUrl(await readFile(new URL('../services/profile.ts', import.meta.url), 'utf8'));
const profile = await import(profileUrl);
const franchiseUrl = toUrl(await readFile(new URL('../services/franchises.ts', import.meta.url), 'utf8'));
const fillerUrl = toUrl(await readFile(new URL('../services/anime-filler.ts', import.meta.url), 'utf8'));
const identity = await import(toUrl((await readFile(new URL('../services/profile-identity.ts', import.meta.url), 'utf8'))
  .replace("from './profile'", `from '${profileUrl}'`).replace("from './anime-filler'", `from '${fillerUrl}'`)));
const analytics = await import(toUrl((await readFile(new URL('../services/analytics.ts', import.meta.url), 'utf8'))
  .replace("from './franchises'", `from '${franchiseUrl}'`).replace("from './anime-filler'", `from '${fillerUrl}'`)));
const uiSource = await readFile(new URL('../features/PublicProfile.tsx', import.meta.url), 'utf8');
const uiTree = ts.createSourceFile('PublicProfile.tsx', uiSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const iconNames = uiTree.statements.filter(ts.isImportDeclaration).find(n => n.moduleSpecifier.text === 'lucide-react').importClause.namedBindings.elements;
const iconBindings = Object.fromEntries(iconNames.map(n => [n.name.text, icons[n.propertyName?.text || n.name.text]]));
const uiBody = uiTree.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(uiTree).replace(/^export /, '')).join('\n');
const bioTree = ts.createSourceFile('ProfileBio.tsx', await readFile(new URL('../features/ProfileBio.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const bioBody = bioTree.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(bioTree).replace(/^export /, '')).join('\n');
const { ProfileBio } = new Function('React', `${compile(bioBody)};return {ProfileBio};`)(React);
const bindings = { React, ProfileBio, IdentityImage: () => null, useState: initial => [initial, () => {}], ...profile, ...iconBindings, AnimeCard: ({ anime }) => React.createElement('div', { 'data-tile': anime.title }, anime.title) };
const ui = new Function(...Object.keys(bindings), `${compile(uiBody)};return {PublicProfileHeader,PublicProfileOverview,ProfileOwnerTools,ProfileIntroduction};`)(...Object.values(bindings));
const compareSource = await readFile(new URL('../features/ProfileCompare.tsx', import.meta.url), 'utf8');
const compareTree = ts.createSourceFile('ProfileCompare.tsx', compareSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const compareBody = compareTree.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(compareTree).replace(/^export /, '')).join('\n');
const compareBindings = { React, ...profile, ArrowUpRight: icons.ArrowUpRight, BookOpen: icons.BookOpen, Scale: icons.Scale, Star: icons.Star, useMemo: React.useMemo, useState: React.useState };
const ProfileCompare = new Function(...Object.keys(compareBindings), `${compile(compareBody)};return ProfileCompare;`)(...Object.values(compareBindings));
const entries = [
  { id: '1', kitsuId: '1', title: 'Watching fixture', status: 'watching', totalEpisodes: 12, watchedEpisodes: 3, imageUrl: 'https://example.test/anime.jpg' },
  { id: 'v1', kitsuId: 'v1', title: 'Reading fixture', status: 'watching', watchedEpisodes: 5, imageUrl: 'https://example.test/vn.jpg' },
  { id: '2', kitsuId: '2', title: 'Dropped fixture', status: 'dropped' },
].map(profile.profileEntry);
const stats = { completed: 1, meanScore: '8.5', knownTime: '14h', eps: 3, daysConsumed: '0.6' };
test('immersive profile has real library media, tabs and follow actions without nested overview cards', () => {
  const html = renderToStaticMarkup(React.createElement(ui.PublicProfileHeader, { name: 'Friend', entries, stats, tab: 'overview', canFollow: true }));
  assert.match(html, /anime\.jpg/); assert.match(html, /vn\.jpg/); assert.match(html, /Statistics/); assert.match(html, /Library/); assert.match(html, /Follow/);
  const overview = renderToStaticMarkup(React.createElement(ui.PublicProfileOverview, { entries, stats }));
  assert.match(overview, /Watching fixture/); assert.match(overview, /Reading fixture/);
  assert.doesNotMatch(overview, /data-tile="Dropped fixture"/);
  assert.match(overview, /Open entire library/);
});
test('private profile header never renders library images or counts', () => {
  const html = renderToStaticMarkup(React.createElement(ui.PublicProfileHeader, { name: 'Friend', entries, stats, privateLibrary: true }));
  assert.doesNotMatch(html, /<img|anime\.jpg|vn\.jpg|3 titles/);
  assert.match(html, /Private library/);
});
test('bio joins the identity header, respects module order and visibility, and keeps safe formatting', () => {
  const value = identity.defaultIdentity(); value.bio = '**Profile introduction** ||Hidden ending|| <script>bad</script>';
  const render = identity => renderToStaticMarkup(React.createElement(ui.PublicProfileHeader, { name: 'Friend', entries, stats, tab: 'overview', identity }));
  const html = render(value);
  assert.match(html, /public-profile-avatar/); assert.match(html, /public-profile-intro/);
  assert.match(html, /<strong>Profile introduction<\/strong>/); assert.doesNotMatch(html, /<script>|<details[^>]*open/);
  assert.ok(html.indexOf('Profile introduction') < html.indexOf('Overview'));
  assert.doesNotMatch(render({ ...value, modules: ['progress', 'bio'] }), /Profile introduction/);
  assert.doesNotMatch(render({ ...value, modules: ['progress'] }), /Profile introduction/);
  const long = render({ ...value, bio: 'Long introduction '.repeat(40) });
  assert.match(long, /aria-expanded="false"/); assert.match(long, /Read more/);
});
const walk = node => !React.isValidElement(node) ? [] : [node, ...React.Children.toArray(node.props.children).flatMap(walk)];
test('visitor view is a discreet icon action, with an explicit exit and no owner tools while previewing', () => {
  let toggled = 0;
  const props = { busy: false, onPreview: () => toggled++, onCustomize() {}, onAccount() {}, onLogout() {} };
  const tree = ui.ProfileOwnerTools({ ...props, preview: false });
  walk(tree).find(node => node.props['aria-label'] === 'View as visitor').props.onClick();
  assert.equal(toggled, 1);
  const html = renderToStaticMarkup(tree);
  assert.doesNotMatch(html, /type="checkbox"/); assert.match(html, /Customize profile/);
  const preview = ui.ProfileOwnerTools({ ...props, preview: true });
  const previewHtml = renderToStaticMarkup(preview);
  assert.match(previewHtml, /Viewing as a visitor/); assert.match(previewHtml, /Exit preview/);
  assert.doesNotMatch(previewHtml, /Customize profile|Manage account|Sign out/);
  walk(preview).find(node => node.type === 'button').props.onClick();
  assert.equal(toggled, 2);
});
test('overview controls open complete status/format libraries and statistics', () => {
  const calls = [];
  const tree = ui.PublicProfileOverview({ entries, stats, onLibrary: (...args) => calls.push(args), onStats: () => calls.push('stats') });
  for (const button of walk(tree).filter(n => n.type === 'button' && n.props.onClick)) button.props.onClick();
  assert.ok(calls.some(call => Array.isArray(call) && call[0] === 'all' && call[1] === 'dropped'));
  assert.ok(calls.some(call => Array.isArray(call) && call[0] === 'vn' && call[1] === 'all'));
  assert.ok(calls.includes('stats'));
});
const pages = await readFile(new URL('../features/Pages.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('Pages.tsx', pages, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'UserProfilePage');
function renderProfile(state, props = {}) {
  const names = component.body.statements.filter(ts.isVariableStatement).flatMap(s => [...s.declarationList.declarations]).filter(n => ts.isArrayBindingPattern(n.name) && n.initializer?.expression?.getText(ast) === 'useState').map(n => n.name.elements[0].name.text);
  let index = 0;
  const values = { loadedTarget: { targetUid: 'friend', currentUserId: 'me', readOnly: false }, libraryEntries: entries, fetching: false, activityLoading: false, ...state };
  const bound = { useLibraryBatch:()=>({limit:48}), MoreTitles:()=>null, ProfileGames:()=>null, useGameLogs: (_db,_app,uid,shared) => ({ entries: uid && shared ? state.sharedGameEntries || [] : [], unavailable:state.gamesError, loading:state.gamesLoading }), React, ...profile, ...analytics, ...identity, ...ui, ProfileCompare, appId: 'test', IdentityShowcase: () => null, ProfileBio, useProfileIdentity: () => ({ identity: state.identity || identity.defaultIdentity(), revision: 0, loading: false, error: '' }), useState: initial => { const name = names[index++]; return [Object.hasOwn(values, name) ? values[name] : typeof initial === 'function' ? initial() : initial, () => {}]; }, useMemo: callback => callback(), useEffect() {}, useContext: () => ({ theme: {} }), ThemeContext: {},
    useFranchiseCatalogue: () => ({ catalogue: {}, state: { loading: false } }),
    AnalyticsDashboard: props => React.createElement('div', { 'data-public-statistics': props.title, 'data-editable': String(props.editableGroups), 'data-counted-minutes': analytics.analyze(props.entries).minutes }),
    ProfileIdentityEditor: () => React.createElement('div', { 'data-profile-editor': 'open' }),
    ActivityHeatmap: () => React.createElement('div'), groupProgressActivity: items => items, LockIcon: icons.Lock, SettingsIcon: icons.Settings, LogoutIcon: icons.LogOut,
    TitleStack: props => React.createElement('div', { 'data-log-owner': props.ownerId, 'data-log-read-only': String(props.readOnly), 'data-shared-progress': props.sharedProgress?.username, 'data-preview-filler': props.visitorPreviewLog?.skippedAnimeFiller, 'data-log-title': props.anime.kitsuId }),
  };
  const Page = new Function(...Object.keys(bound), `${compile(component.getText(ast).replace(/^export /, ''))};return UserProfilePage;`)(...Object.values(bound));
  return renderToStaticMarkup(React.createElement(Page, { db: {}, ownerLibrary:state.myList || [], currentUserId: 'me', targetUser: { uid: 'friend', username: 'Friend' }, readOnly: false, ...props }));
}
test('account controls appear only on the signed-in owner profile', () => {
  const state = { loadedTarget: { targetUid: 'me', currentUserId: 'me', readOnly: false } };
  const props = { targetUser: { uid: 'me', username: 'Owner' }, onLogout() {} };
  assert.match(renderProfile(state, props), /Manage account/);
  assert.match(renderProfile(state, props), /aria-label="Sign out"/);
  assert.doesNotMatch(renderProfile({}, { onLogout() {} }), /Manage account|aria-label="Sign out"/);
  assert.doesNotMatch(renderProfile({ loadedTarget: { ...state.loadedTarget, readOnly: true } }, { ...props, readOnly: true }), /Manage account|aria-label="Sign out"/);
});
test('the settings shortcut opens Customize Profile for the owner only', () => {
  const state = { loadedTarget: { targetUid: 'me', currentUserId: 'me', readOnly: false } };
  assert.match(renderProfile(state, { targetUser: { uid: 'me', username: 'Owner' }, customize: true }), /data-profile-editor="open"/);
  assert.doesNotMatch(renderProfile({}, { customize: true }), /data-profile-editor="open"/);
});
test('a member can track a title from another profile in their own log', () => {
  const state = { selectedAnimeData: entries[0], selectedOwnerId: 'friend' };
  assert.match(renderProfile(state), /data-log-owner="me" data-log-read-only="false" data-shared-progress="Friend"/);
  assert.match(renderProfile({ ...state, loadedTarget: { targetUid: 'friend', currentUserId: null, readOnly: true } }, { currentUserId: null, readOnly: true }), /data-log-owner="friend" data-log-read-only="true"/);
  assert.doesNotMatch(renderProfile({ ...state, libraryPrivate: true }), /data-log-owner/);
});
test('Compare shows score coverage and opens the matching log from the viewer’s own provider', () => {
  const theirs = profile.profileEntry({ id: 'anilist:20', title: 'Naruto', score: 9, status: 'completed', totalEpisodes: 220, watchedEpisodes: 220 });
  const mine = profile.profileEntry({ id: '11', anilistId: 20, title: 'Naruto', score: 8.5, status: 'watching', totalEpisodes: 220, watchedEpisodes: 120 });
  const state = { tab: 'compare', libraryEntries: [theirs], myList: [mine], selectedAnimeData: theirs, selectedOwnerId: 'friend' };
  const html = renderProfile(state);
  assert.match(html, /Rated by both/);
  assert.match(html, /Average score gap/);
  assert.match(html, /8.5\/10/);
  assert.match(html, /120 \/ 220 eps/);
  assert.match(html, /data-log-title="11"/);
  assert.doesNotMatch(renderProfile({ ...state, libraryPrivate: true }), /Shared library|Average score gap/);
});
test('default bio renders exactly once and a deliberately reordered bio keeps its position', () => {
  const value = identity.defaultIdentity(); value.bio = 'Unique introduction fixture';
  const html = renderProfile({ identity: value });
  assert.equal(html.split(value.bio).length - 1, 1); assert.ok(html.indexOf(value.bio) < html.indexOf('Overview'));
  const moved = renderProfile({ identity: { ...value, modules: ['progress', 'bio'] } });
  assert.equal(moved.split(value.bio).length - 1, 1); assert.ok(moved.indexOf(value.bio) > moved.indexOf('In progress'));
});
test('public statistics uses target library, disables grouping writes, and respects privacy/error guards', () => {
  const html = renderProfile({ tab: 'stats' });
  assert.match(html, /data-public-statistics="Friend&#x27;s Statistics"/); assert.match(html, /data-editable="false"/);
  assert.doesNotMatch(renderProfile({ tab: 'stats', libraryPrivate: true }), /data-public-statistics/);
  assert.doesNotMatch(renderProfile({ tab: 'stats', loadError: 'Permission denied' }), /data-public-statistics/);
});
test('visitor overview and statistics recompute filler-adjusted totals from the shared library', async () => {
  const { animeFillerGuide } = await import(fillerUrl);
  const list = [[20, 'Naruto'], [1735, 'Naruto: Shippuden']].map(([id, title]) => {
    const kitsuId = `anilist:${id}`;
    const guide = animeFillerGuide(kitsuId);
    return profile.profileEntry(identity.publicLibraryEntry({
      kitsuId, title, status: 'completed', watchedEpisodes: guide.total, totalEpisodes: guide.total,
      skippedAnimeFiller: guide.episodes, durationMinutes: 23, notes: 'private',
    }));
  });
  assert.match(renderProfile({ libraryEntries: list }), /427 episodes/);
  assert.match(renderProfile({ libraryEntries: list }), /163h 41m/);
  assert.match(renderProfile({ libraryEntries: list, tab: 'stats' }), /data-counted-minutes="9821"/);
  const guest = renderProfile({ libraryEntries: list, loadedTarget: { targetUid: 'friend', currentUserId: null, readOnly: true }, tab: 'stats' }, { currentUserId: null, readOnly: true });
  assert.match(guest, /data-counted-minutes="9821"/);
  const reverted = list.map(entry => profile.profileEntry(identity.publicLibraryEntry({ ...entry, skippedAnimeFiller: '' })));
  assert.match(renderProfile({ libraryEntries: reverted, tab: 'stats' }), /data-counted-minutes="16560"/);
});
test('owner visitor preview uses saved filler while the shared library excludes it', () => {
  const id = 'anilist:20';
  const entry = profile.profileEntry({ id, kitsuId: id, title: 'Naruto', status: 'completed', totalEpisodes: 220, watchedEpisodes: 220, durationMinutes: 23 });
  const ownFillerPreview = new Map([[id, { skippedAnimeFiller: '26, 97' }]]);
  const visitorPreview = true;
  const state = {
    libraryEntries: [entry], visitorPreview,
    loadedTarget: { targetUid: 'me', currentUserId: 'me', readOnly: false, visitorPreview },
    tab: 'stats', selectedAnimeData: entry, selectedOwnerId: 'me',
  };
  const props = { targetUser: { uid: 'me', username: 'Owner' }, ownFillerPreview };
  const html = renderProfile(state, props);
  assert.match(html, /data-counted-minutes="5014"/);
  assert.match(html, /data-preview-filler="26, 97"/);
  assert.match(html, /Filler totals in this preview come from your saved log/);
  assert.match(renderProfile({ ...state, tab: 'overview' }, props), /83h 34m/);
  const regularVisitor = renderProfile({ libraryEntries: [entry], tab: 'stats', visitorPreview,
    loadedTarget: { targetUid: 'friend', currentUserId: 'me', readOnly: false, visitorPreview } }, { ownFillerPreview });
  assert.match(regularVisitor, /data-counted-minutes="5060"/);
  assert.doesNotMatch(regularVisitor, /Filler totals in this preview/);
  assert.doesNotMatch(renderProfile({ ...state, libraryPrivate: true }, props), /data-preview-filler|data-counted-minutes/);
});

test('each comparison collection handles rated, planned and unmatched titles',()=>{
  const mine = [profile.profileEntry({id:'v1',title:'Shared',score:8,status:'watching'})];
  const theirs = [profile.profileEntry({id:'v1',title:'Shared',score:9,status:'reading'}),
    profile.profileEntry({id:'v2',title:'Suggested',score:9.5,status:'completed'})];
  const comparison = profile.compareProfileLibraries(mine,theirs);
  for (const focus of ['all','picks','favorites','split','together','backlog','next']) {
    let index=0;
    const bindings={...compareBindings,useState:value=>React.useState(index++===1?focus:value)};
    const View=new Function(...Object.keys(bindings),compile(compareBody)+';return ProfileCompare;')(...Object.values(bindings));
    const html=renderToStaticMarkup(React.createElement(View,{comparison,friendName:'Friend',checking:false,onSelect(){}}));
    assert.match(html,/at least 3 shared titles/);
    if(focus==='picks') assert.match(html,/Suggested/);
    if(['favorites','together'].includes(focus)) assert.match(html,/8\/10/);
    if(['split','next','backlog'].includes(focus)) assert.match(html,/No titles match/);
  }
});

test('visitor preview and friend profile count the same shared game minutes without private Steam logs',()=>{
  const game={id:'game:steam:1902690',mediaType:'game',title:'Shared game',playtimeMinutes:125,status:'playing',score:8};
  const state={libraryEntries:[],sharedGameEntries:[game],targetLibraryPublic:true};
  const preview={...state,visitorPreview:true,loadedTarget:{targetUid:'me',currentUserId:'me',readOnly:false,visitorPreview:true}};
  const props={targetUser:{uid:'me',username:'Me'},gameLogs:[{...game,id:'game:steam:111',title:'Private',playtimeMinutes:990}]};
  assert.match(renderProfile(state),/1 games in library/);
  assert.match(renderProfile({...state,tab:'stats'}),/data-counted-minutes="125"/);
  assert.match(renderProfile({...preview,tab:'stats'},props),/data-counted-minutes="125"/);
  assert.match(renderProfile({...preview,tab:'stats',targetLibraryPublic:false},props),/data-counted-minutes="0"/);
  assert.match(renderProfile({...state,tab:'stats',gamesLoading:true}),/Loading statistics/);
  assert.match(renderProfile({...state,tab:'stats',gamesError:true}),/Retry games/);
});

test('visitor profile, owner preview and header count the same verified anime once and include manga time',()=>{
  const anime=profile.profileEntry({id:'anilist:60122',title:'Test',status:'completed',updatedAt:7,totalEpisodes:12,durationMinutes:24});
  const older=profile.profileEntry({...anime,id:'123',kitsuId:'123',anilistId:60122,updatedAt:1});
  const manga=profile.profileEntry({id:'manga:123',title:'Test',status:'completed',mediaType:'manga',readingTimeHours:1.25});
  const libraryEntries=[anime,older,manga];
  assert.match(renderProfile({libraryEntries,tab:'stats'}),/data-counted-minutes="363"/);
  assert.match(renderProfile({libraryEntries,tab:'overview'}),/6h 3m/);
  const preview=renderProfile({libraryEntries:[anime,older,{...manga,readingTimeHours:undefined}],tab:'stats',visitorPreview:true,
    loadedTarget:{targetUid:'me',currentUserId:'me',readOnly:false,visitorPreview:true}},
    {targetUser:{uid:'me',username:'Me'},ownFillerPreview:new Map([[manga.id,{readingTimeHours:1.25}]])});
  assert.match(preview,/data-counted-minutes="363"/);
  assert.match(preview,/Visitors will see it once sharing is enabled/);
});

test('View all keeps the in-progress medium selected on a profile', () => {
  for (const media of ['all','anime','manga','vn','game']) {
    const calls = [];
    const tree = ui.PublicProfileOverview({entries, stats, media, onLibrary:(...args)=>calls.push(args)});
    const button = walk(tree).find(n=>n.type==='button' && String(n.props.children?.[0]).includes('View all'));
    button.props.onClick();
    assert.deepEqual(calls, [[media,'watching']]);
  }
});

test('You might like includes fresh plans and skips already started, mirrored or hidden entries',()=>{
  const mine=[{id:'v1',status:'planned'},{id:'v2',status:'planned',watchedEpisodes:10},
    {id:'v3',status:'planned',completedAt:'2025-12-01'},{id:'v4',hiddenFromStats:true},
    {id:'game:steam:5',linkedVnId:'v4'}].map(profile.profileEntry);
  const theirs=[...mine.map(({id})=>({id})),{id:'v6'}].map(({id})=>profile.profileEntry({id,status:'completed',title:'Pick '+id,score:9}));
  const comparison=profile.compareProfileLibraries(mine,theirs);
  let index=0;
  const bindings={...compareBindings,useState:value=>React.useState(index++===1?'picks':value)};
  const View=new Function(...Object.keys(bindings),compile(compareBody)+';return ProfileCompare;')(...Object.values(bindings));
  const html=renderToStaticMarkup(React.createElement(View,{comparison,friendName:'Friend',checking:false,onSelect(){}}));
  assert.match(html,/Pick v1/);
  assert.match(html,/On your planned list/);
  assert.match(html,/Pick v6/);
  assert.doesNotMatch(html,/Pick (v[234]|game)/);
});
