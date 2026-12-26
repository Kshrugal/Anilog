import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { motion } from 'framer-motion';
import * as icons from 'lucide-react';
import ts from 'typescript';

const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(compile(source)).toString('base64')}`;
const profileSource = await readFile(new URL('../services/profile.ts', import.meta.url), 'utf8');
const profile = await import(url(profileSource));
const tracking = await readFile(new URL('../services/tracking.ts', import.meta.url), 'utf8');
const source = (await readFile(new URL('../services/home-library.ts', import.meta.url), 'utf8')).replace("from './profile'", `from '${url(profileSource)}'`).replace("from './tracking'", `from '${url(tracking)}'`);
const home = await import(url(source));
const entries = [
  { id: '1', title: 'Anime', status: 'watching', watchedEpisodes: 3, totalEpisodes: 12, updatedAt: 100 },
  { id: 'v1', title: 'Novel', status: 'reading', watchedEpisodes: 98, updatedAt: { seconds: 1 } },
  { id: '2', title: 'Finished', status: 'completed', watchedEpisodes: 12, totalEpisodes: 12 },
  { id: 'v2', title: 'Finished novel', status: 'watching', watchedEpisodes: 100 },
  { id: '3', title: 'Unknown length', status: 'watching', watchedEpisodes: 13, updatedAt: 50 },
  { id: '4', title: 'Backlog', status: 'planning' },
];
test('resume queue handles both media, legacy reading states, completion limits and stable recency', () => {
  assert.deepEqual(home.resumeQueue(entries).map(entry => entry.id), ['v1', '1', '3']);
  assert.deepEqual(home.resumeQueue(entries, 'vn').map(entry => entry.id), ['v1']);
  assert.deepEqual(home.resumeQueue(entries, 'anime').map(entry => entry.id), ['1', '3']);
  assert.deepEqual(home.resumeQueue([]), []);
  assert.equal(home.resumeQueue(entries)[0].mediaType, 'vn');
  assert.equal(entries[1].mediaType, undefined, 'normalization must not mutate saved records');
});
test('status counts are individual library records, and labels reflect the media filter', () => {
  assert.deepEqual(home.libraryStatusCounts(entries), { all: 6, watching: 4, completed: 1, planned: 1, paused: 0, dropped: 0 });
  assert.equal(home.libraryStatusCounts(entries, 'vn').all, 2);
  assert.equal(home.homeStatusLabel('watching'), 'In progress');
  assert.equal(home.homeStatusLabel('watching', 'anime'), 'Watching');
  assert.equal(home.homeStatusLabel('watching', 'vn'), 'Reading');
});
test('progress commands accurately describe recording, including the final VN percentage', () => {
  assert.equal(home.progressCommand(entries[0]), 'Log episode 4');
  assert.equal(home.progressCommand(profile.profileEntry(entries[1])), 'Log 2% read');
  assert.equal(home.progressCommand(entries[1]), 'Log 2% read');
  assert.equal(home.progressCommand(profile.profileEntry(entries[3])), null);
});
test('saved views reject invalid storage shapes and never retain arbitrary fields', () => {
  const config = { statusFilter: 'all', mediaFilter: 'vn', collectionFilter: 'favorites', tagFilter: 'weekend', sortBy: 'score', viewMode: 'journal' };
  for (const input of [null, {}, 'invalid']) assert.deepEqual(home.normalizeSavedViews(input), []);
  const result = home.normalizeSavedViews([{ id: 1, name: 'Valid', private: 'ignored', config: { ...config, extra: 'ignored' } }, { id: 2, name: 'Invalid', config: { ...config, viewMode: 'unknown' } }]);
  assert.equal(result.length, 1); assert.equal(result[0].private, undefined); assert.equal(result[0].config.extra, undefined);
  assert.equal(home.normalizeSavedViews(Array.from({ length: 8 }, (_, id) => ({ id, name: 'View', config }))).length, 5);
});

const uiSource = await readFile(new URL('../features/HomeResume.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('HomeResume.tsx', uiSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const body = ast.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(ast).replace(/^export /, '')).join('\n');
const bindings = { React, motion, ...Object.fromEntries(['BookOpen', 'Check', 'ChevronDown', 'Gamepad2', 'Loader2', 'Tv'].map(name => [name, icons[name]])), ...profile, ...home };
const { HomeResume } = new Function(...Object.keys(bindings), `${compile(body)};return {HomeResume};`)(...Object.values(bindings));
const walk = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(walk)] : [];
test('resume selection and opening never record progress; logging is a separate command', () => {
  const queue = home.resumeQueue(entries), calls = [];
  const props = { entries: queue, selected: queue[0], theme: {}, pending: false, onOpen: entry => calls.push(['open', entry.id]), onSelect: id => calls.push(['select', id]), onIncrement: entry => calls.push(['log', entry.id]) };
  const controls = walk(HomeResume(props));
  controls.find(node => node.type === 'select').props.onChange({ target: { value: '1' } });
  controls.find(node => node.type === 'button' && node.props.title === `Open ${queue[0].title}`).props.onClick();
  assert.deepEqual(calls, [['select', '1'], ['open', 'v1']]);
  controls.find(node => node.props.className === 'home-log-progress').props.onClick();
  assert.deepEqual(calls.at(-1), ['log', 'v1']);
  const html = renderToStaticMarkup(React.createElement(HomeResume, { ...props, pending: true }));
  assert.match(html, /disabled=""/); assert.match(html, /Saving/); assert.doesNotMatch(html, /Watch Next|Read Next/);
  const unknown = walk(HomeResume({ ...props, selected: queue.find(entry => entry.id === '3') })).find(node => node.props.role === 'progressbar');
  assert.equal(unknown.props['aria-valuenow'], undefined); assert.equal(unknown.props['aria-valuemax'], undefined);
});

test('outgoing library grids remain animated but cannot receive input or screen-reader focus', async () => {
  const source = await readFile(new URL('../features/LibraryGrid.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('LibraryGrid.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(ast).replace(/^export /, '')).join('\n');
  const motion = { div: React.forwardRef(function TestDiv(props, ref) { return React.createElement('div', { ref, inert: props.inert, 'aria-hidden': props['aria-hidden'], style: props.style }, props.children); }) };
  for (const present of [false, true]) {
    const { LibraryGrid } = new Function('React', 'motion', 'useIsPresent', `${compile(body)};return {LibraryGrid};`)(React, motion, () => present);
    const html = renderToStaticMarkup(React.createElement(LibraryGrid, { className: 'grid', variants: {} }, 'Library'));
    assert.equal(html.includes('inert=""'), !present); assert.equal(html.includes('aria-hidden="true"'), !present); assert.equal(html.includes('pointer-events:none'), !present);
  }
});

test('calendar uses local dates, counts beyond 100 events and marks the cursor day incomplete', async () => {
  const { calendarDays } = await import(url(await readFile(new URL('../services/activity-days.ts', import.meta.url), 'utf8')));
  const today = new Date(2026, 2, 30, 12);
  const timestamp = new Date(2026, 2, 29, 23, 59);
  const events = [...Array.from({ length: 150 }, () => ({ timestamp })), { timestamp: { toDate: () => new Date(today) } }, {}, { timestamp: new Date(2025, 1, 1) }];
  const days = calendarDays(today, events, timestamp.getTime());
  assert.equal(days.length, 60);
  assert.equal(new Set(days.map(day => day.date.toDateString())).size, 60);
  assert.equal(days.at(-2).count, 150);
  assert.equal(days.at(-2).partial, true);
  assert.equal(days.at(-1).count, 1);
  assert.equal(days.at(-1).partial, false);
  assert.equal(calendarDays(today, events).some(day => day.partial), false);
});

test('planned picker includes games and respects the active medium', () => {
  const library = [{ id: 'game:steam:11', mediaType: 'game', status: 'planned' },
    { id: 'v3', mediaType: 'vn', status: 'planned' }, { id: 'game:steam:12', mediaType: 'game', status: 'playing' }];
  assert.equal(profile.profileLibrary(library, 'all', 'planned').items.length, 2);
  assert.deepEqual(profile.profileLibrary(library, 'game', 'planned').items.map(profile.profileMediaId), ['game:steam:11']);
});

const discovery = await import(url(await readFile(new URL('../services/discovery.ts', import.meta.url), 'utf8')));
test('Home keeps its default pair, honors reordering, and safely ignores unknown saved settings', () => {
  const defaults = discovery.homePreferences();
  assert.deepEqual(defaults.order.filter(id=>!defaults.hidden.includes(id)), ['resume','activity']);
  const layout = discovery.homePreferences({ order: ['activity','deleted','activity','next'], hidden: ['resume','deleted'], carousel:true });
  assert.deepEqual(layout.order.slice(0,2), ['activity','next']);
  assert.equal(new Set(layout.order).size, defaults.order.length);
  assert.deepEqual(layout.hidden, ['resume']);
  assert.equal(layout.carousel, true);
  assert.deepEqual(discovery.homePreferences(null), defaults);
});

test('Discover filters use library status separately from release status and preserve original ranking', () => {
  const items = [
    {id:'a',attributes:{status:'FINISHED',seasonYear:2026,popularity:220,episodeLength:24}},
    {id:'b',attributes:{status:'RELEASING',seasonYear:2026,popularity:380,episodeLength:46}},
    {id:'v2',released:'2025-03-09',minutes:300,attributes:{}},
  ];
  const filter = patch => discovery.filterResults(items,{...discovery.emptyFilters,...patch},new Map([['a',{status:'completed'}]])).map(item=>item.id);
  assert.deepEqual(filter({year:'2026',hideCompleted:true}),['b']);
  assert.deepEqual(filter({duration:'30'}),['a']);
  assert.deepEqual(filter({status:'RELEASING'}),['b']);
  assert.deepEqual(filter({year:'2025'}),['v2']);
  assert.deepEqual(filter({sort:'popularity'}),['b','a','v2']);
  assert.deepEqual(filter({}),['a','b','v2']);
});

test('personal picks explain overlap, reduce dropped signals and skip hidden or consumed entries', () => {
  const library = [
    {id:'a',title:'Loved',status:'completed',score:10,genres:['Drama','Action']},
    {id:'b',title:'Dropped',status:'dropped',score:9,genres:['Action']},
    {id:'c',title:'Private',status:'completed',favorite:true,score:10,genres:['Fantasy'],hiddenFromStats:true},
  ];
  const ranked = discovery.rankPicks(library,[...library,{id:'d',genres:['Action']},{id:'e',genres:['Drama','Action']},{id:'f',genres:['Fantasy']}]);
  assert.equal(ranked[0].item.id,'e');
  assert.match(ranked[0].reason,/Loved/);
  assert.equal(ranked.length,2);
  assert.deepEqual(discovery.signalGenres(library),['Drama','Action']);
  assert.equal(discovery.rankPicks([], [{id:'z',priority:'high',status:'planned'}])[0].reason,'High on your list');
});

async function moduleUrl(name) {
  let code=await readFile(new URL('../services/'+name+'.ts',import.meta.url),'utf8');
  for (const [,dep] of code.matchAll(/^import (?!type ).* from '\.\/([\w-]+)'/gm)) {
    code=code.replace("from './"+dep+"'", "from '"+await moduleUrl(dep)+"'");
  }
  return url(code);
}
const {backlog,shortlist,cataloguePicks,titleConnections,savedIndex}=await import(await moduleUrl('backlog'));

test('remaining time counts progress, skipped filler and cached VN estimates but never treats logged hours as length',()=>{
  const rows=backlog([
    {id:'1',title:'Series',status:'watching',watchedEpisodes:3,totalEpisodes:10,durationMinutes:24,skippedAnimeFiller:'2,5-6'},
    {id:'2',title:'Ongoing',status:'planning',totalEpisodes:10,durationMinutes:24,nextAiringEpisode:{episode:5}},
    {id:'v3',title:'Novel',status:'on_hold',watchedEpisodes:75,vnPlaytimeHours:9},
    {id:'game:steam:9',title:'Game',status:'playing',playtimeMinutes:379},
    {id:'manga:5',title:'Book',status:'reading',readingTimeHours:2,totalEpisodes:49},
    {id:'game:steam:10',status:'planned',linkedVnId:'v3'},
    {id:'4',status:'planned',hiddenFromStats:true},
    {id:'5',status:'completed'},{id:'6',status:'dropped'}
  ],{v3:{key:'v3',title:'Novel',estimatedLengthMinutes:240}});
  assert.equal(rows.length,5);
  assert.deepEqual(shortlist(rows,'','','short',120,[]).map(r=>r.minutes),[60,120]);
  assert.deepEqual(shortlist(rows,'','watching','short',120,[]).map(r=>r.id),['1']);
  assert.equal(shortlist(rows,'vn','paused','match',60,['v3']).length,0);
  assert.equal(shortlist(rows,'game','watching','recent',0,[])[0].minutes,null);
  assert.equal(shortlist(rows,'manga','','old',0,[])[0].minutes,null);
});

test('discover uses cached developers and excludes duplicates, saved aliases and private signals',()=>{
  const source={id:'v1',title:'Loved story',favorite:true,status:'completed',notes:'secret'};
  const candidate={id:'v2',title:'Other story',developers:[{name:'Studio A'}]};
  const nodes={v1:{key:'v1',title:source.title,developers:[{name:'Studio A'}]},
    'anilist:22':{key:'anilist:22',title:'Alias',aliases:['kitsu:33']}};
  const picks=cataloguePicks([source,{id:'33',status:'planned'}],
    [candidate,candidate,{...candidate,id:'anilist:22'}],nodes);
  assert.equal(picks.length,1);
  assert.equal(picks[0].item,candidate);
  assert.match(picks[0].reason,/Studio A.*Loved story/);
  assert.doesNotMatch(picks[0].reason,/secret/);
  assert.equal(cataloguePicks([{...source,hiddenFromStats:true}],[candidate],nodes).length,0);
});

test('priority, cross-media series, genre penalties and sparse libraries keep the full backlog usable',()=>{
  const rows=backlog([
    {id:'v1',title:'Story',franchiseName:'Universe',status:'completed',score:9.5},
    {id:'1',title:'Show',status:'planned',genres:['Drama']},
    {id:'2',title:'Abandoned',status:'dropped',genres:['Drama']},
    {id:'game:steam:123',title:'Game',status:'planned',franchiseName:'Universe'},
    {id:'3',title:'New',status:'planned',priority:'high'},
    {id:'4',title:'Untimed',status:'planned'}
  ],{});
  assert.deepEqual(rows.map(r=>r.title),['Game','New','Untimed','Show']);
  assert.match(rows[0].reason,/Universe.*Story.*9.5/);
  assert.equal(rows[3].reason,'');
  assert.deepEqual(backlog([],{}),[]);
});

test('offline copies are opt-in, account-scoped and limited to display fields',async()=>{
  const store=new Map();
  const storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const code=await readFile(new URL('../services/offline.ts',import.meta.url),'utf8');
  const {readCopy,storeCopy,forgetCopy,browsingCopy}=new Function('localStorage','profileEntry','profileProgress',
    compile(code.replace(/^import .*$/gm,'').replace(/^export /gm,''))+';return {readCopy,storeCopy,forgetCopy,browsingCopy};')(storage,profile.profileEntry,profile.profileProgress);
  assert.equal(readCopy('a'),null);
  storeCopy('a',[
    {id:'v3',title:'Story',watchedEpisodes:80,status:'reading',notes:'private',vnJournal:{},moments:['private'],personalTags:['private']},
    {id:'game:steam:12',title:'Game',playtimeMinutes:120,status:'playing',steamId:'private'},
    {id:'game:steam:13',title:'Linked',linkedVnId:'v3'},
    {id:'4',title:'Hidden',hiddenFromStats:true},
  ]);
  assert.equal(readCopy('b'),null);
  const rows=readCopy('a').rows;
  assert.deepEqual(browsingCopy([],null,readCopy('a')).rows,[rows[0]]);
  assert.deepEqual(browsingCopy([],[],readCopy('a')).rows,[]);
  assert.deepEqual(browsingCopy(null,[],readCopy('a')).rows,[rows[1]]);
  assert.deepEqual(browsingCopy([], [rows[0]], null).rows,[rows[0]]);
  assert.equal(browsingCopy(null,null,readCopy('b')),null);
  assert.deepEqual(rows.map(r=>r.progress),['2h played','80% read']);
  assert.deepEqual(Object.keys(rows[1]).sort(),['medium','progress','score','status','title']);
  assert.doesNotMatch(JSON.stringify(rows),/private|Linked|Hidden/);
  forgetCopy('a');
  assert.equal(readCopy('a'),null);
  storage.getItem=()=>'{';
  assert.equal(readCopy('a'),null);
});

test('large library search and counts include entries beyond the initial batch',()=>{
  const rows=Array.from({length:5000},(_,i)=>({id:String(i),title:'Story '+i,status:i%2?'completed':'watching'}));
  assert.equal(home.libraryStatusCounts(rows).completed,2500);
  assert.equal(profile.profileLibrary(rows,'all','completed','Story 4999').items[0].id,'4999');
  assert.equal(rows[0].id,'0');
});

test('resume cues respect local airing dates, episode boundaries and stale schedules',()=>{
  const now=Date.UTC(2026,2,10);
  const item={id:'anilist:9',totalEpisodes:28,watchedEpisodes:18,nextAiringEpisode:{episode:22,airingAt:now/1000+7200}};
  assert.match(home.airingHint(item,now),/^3 episodes behind · Ep 22/);
  assert.match(home.airingHint({...item,watchedEpisodes:21},now),/^Caught up/);
  assert.match(home.airingHint({...item,watchedEpisodes:20},now),/^1 episode behind/);
  assert.equal(home.airingHint(item,now+7200000),'');
  assert.equal(home.airingHint(item,now,null),'');
  for(const change of [{mediaType:'manga'},{mediaType:'vn'},{mediaType:'game'},{watchedEpisodes:22},{totalEpisodes:20},{nextAiringEpisode:{episode:22}}])
    assert.equal(home.airingHint({...item,...change},now),'');
});

test('quick picks use started series, known remaining time and genuine old updates',()=>{
  const day=86400000,now=day*1000;
  const rows=backlog([
    {id:'1',title:'Original',franchiseName:'Series',status:'watching'},
    {id:'v2',title:'Novel',franchiseName:'Series',status:'planned',updatedAt:now-90*day,estimatedLengthMinutes:300},
    {id:'v3',title:'New',status:'planned',updatedAt:now-day,estimatedLengthMinutes:301},
    {id:'4',title:'Unknown',status:'planned'},
    {id:'5',title:'Hidden',hiddenFromStats:true,franchiseName:'Series',status:'planned'}
  ],{});
  for (const [goal,medium,budget] of [['series','',0],['waiting','',0],['','vn',300]])
    assert.deepEqual(shortlist(rows,medium,'planned','match',budget,[],goal,now).map(x=>x.id),['v2']);
});

test('related items use the viewer’s verified IDs and custom franchises without linking hidden or mirrored games',()=>{
  const anime={id:'kitsu:1',anilistId:11,title:'Start',status:'completed',franchiseName:'Saga'};
  const library=[anime,{id:'manga:11',title:'Start',status:'planned'},
    {id:'v2',title:'Other',status:'planned',franchiseName:'Saga'},
    {id:'game:steam:3',title:'Game',franchiseName:'Saga'},
    {id:'game:steam:4',linkedVnId:'v2',franchiseName:'Saga'},
    {id:'game:steam:5',hiddenFromStats:true,franchiseName:'Saga'}];
  const {saved,linked}=titleConnections({id:'anilist:11'},library,{});
  assert.equal(saved.get('anilist:11'),anime);
  assert.equal(saved.get('manga:11').status,'planned');
  assert.deepEqual(linked.map(x=>x.id),['v2','game:steam:3']);
  assert.equal(savedIndex([]).size,0);
});

const {restorePlan,libraryIssues}=await import(await moduleUrl('library-care'));
test('library health separates adaptations, dates, progress, Steam links and verified duplicates',()=>{
  const good={id:'anilist:20',title:'Series',imageUrl:'cover',watchedEpisodes:2,totalEpisodes:5};
  const rows=libraryIssues([good,{...good,id:'manga:20'}, {...good,id:'kitsu:3',anilistId:20},
    {...good,id:'v5',watchedEpisodes:130,startedAt:'2026-02-30',vnJournal:{steamPlaytime:{appId:50,steamId:'original'}}},
    {id:'anilist:21',title:'Other'}],{steamId:'new'});
  assert.deepEqual(rows.map(r=>r.reasons),[['Duplicate provider ID'],['Check progress','Check dates','Check Steam link'],['Missing cover']]);
});

test('backup restores only supported private fields and skips existing, linked, duplicate and malformed records',()=>{
  const base={title:'Title',status:'watching',imageUrl:'https://untrusted.invalid/x',score:8.5,watchedEpisodes:2,notes:'saved',shareNoteActivity:true};
  const game={id:'game:steam:41',title:'Played',playtimeMinutes:120,status:'playing',score:8,shareOnProfile:true,steamPlaytime:{steamId:'secret'}};
  const file={username:'Test',exportedAt:'2026-01-01T00:00:00Z',activity:[{id:'unsafe'}],games:[game,{...game,id:'game:steam:42',linkedVnId:'v1'}],
    animeList:[{...base,id:'anilist:1'}, {...base,id:'anilist:2',imageUrl:'approved'}, {...base,id:'manga:2',readingTimeHours:2},
      {...base,id:'v1',vnJournal:{private:true},vnPlaytimeHours:2}, {...base,id:'v1'}, {...base,id:'../settings'}, {...base,id:'v5',watchedEpisodes:101},
      {...base,id:'1',kitsuId:'222'}, {...base,id:'v9',score:11}, {...base,id:'v8',startedAt:'2025-02-30'}]};
  const result=restorePlan(file,[{id:'kitsu:7',anilistId:1}],url=>url==='approved');
  assert.deepEqual(result.entries.map(r=>r.id),['anilist:2','manga:2','v1','game:steam:41']);
  assert.equal(result.entries[0].data.imageUrl,'approved');
  assert.equal(result.entries[1].data.readingTimeHours,2);
  assert.equal(result.entries[2].data.vnPlaytimeHours,2);
  assert.equal(result.entries[3].data.playtimeMinutes,120);
  assert.ok(result.entries.every(({data})=>data.hiddenFromStats && !data.shareNoteActivity && !data.shareOnProfile));
  assert.doesNotMatch(JSON.stringify(result.entries),/untrusted|steamPlaytime|vnJournal|unsafe|secret/);
  assert.equal(result.unsupported,6);
  assert.equal(result.duplicates,2);
  assert.throws(()=>restorePlan({animeList:[]},[],()=>true));
});

test('offline share links prefer the network and exclude private, OAuth and API routes', async () => {
  const source=await readFile(new URL('../public/offline-worker.js',import.meta.url),'utf8');
  const handlers={}, origin='https://example.test', reads=[];
  let online=true;
  new Function('self','fetch','caches',source)(
    {location:{origin},addEventListener:(key,fn)=>{handlers[key]=fn;}},
    async()=>{if(!online) throw new Error('offline');return 'live';},
    {match:async(key,options)=>{reads.push([key,options.cacheName]);return 'shell';}}
  );
  const request=(path,method='GET',mode='navigate')=>{
    let result;
    handlers.fetch({request:{url:new URL(path,origin).href,method,mode},respondWith:value=>{result=value;}});
    return result;
  };
  assert.equal(await request('/social?activity=a&reply=b'),'live');
  assert.deepEqual(reads,[]);
  online=false;
  for(const path of ['/social?activity=a&reply=b','/search?title=anime%3A1','/stats']) {
    assert.equal(await request(path),'shell');
    assert.deepEqual(reads.pop(),['/offline-shell','anilog-shell-v1']);
  }
  for(const path of ['/profile?steam=1','/search?title=x&code=secret','/api/steam','/users/a','https://other.test/stats'])
    assert.equal(request(path),undefined);
  assert.equal(request('/social','POST'),undefined);
  assert.equal(request('/search?title=x','GET','cors'),undefined);
  assert.deepEqual(reads,[]);
});

test('dialog focus wraps in both directions and respects native dialogs, blocked saves and IME', async()=>{
  const source=await readFile(new URL('../features/useDialogFocus.ts',import.meta.url),'utf8');
  const document={body:{style:{overflow:'auto'}},addEventListener:(_,fn)=>{document.key=fn;},removeEventListener:()=>{delete document.key;}};
  class Control {
    isConnected=true;
    focus(){document.activeElement=this;}
    getClientRects(){return [1];}
    closest(){return null;}
  }
  const first=new Control(), last=new Control(), previous=new Control(), modal=new Control();
  modal.querySelectorAll=()=>[first,last];
  modal.contains=node=>[modal,first,last].includes(node);
  previous.focus();
  let cleanup,closed=0;
  const hook=new Function('useEffect','useRef','document','window','HTMLElement','cancelAnimationFrame',
    compile(source.replace(/^import .*$/gm,'').replace('export function','function'))+';return useDialogFocus;')(
    fn=>{cleanup=fn();},initial=>({current:initial===null?modal:initial}),document,{},Control,()=>{});
  hook(()=>closed++);
  const key=(key,extra={})=>document.key({key,preventDefault(){},...extra});
  key('Tab'); assert.equal(document.activeElement,first);
  key('Tab',{shiftKey:true}); assert.equal(document.activeElement,last);
  key('Tab'); assert.equal(document.activeElement,first);
  key('Escape',{isComposing:true});
  document.activeElement={closest:()=>({contains:()=>false})};
  key('Escape');key('Tab');
  assert.equal(closed,0);
  last.focus();key('Escape');assert.equal(closed,1);
  cleanup();assert.equal(document.activeElement,previous);
  assert.equal(document.body.style.overflow,'auto');
  hook(()=>closed++,true);key('Escape');assert.equal(closed,1);cleanup();
});
