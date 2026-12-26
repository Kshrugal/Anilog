import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const cacheSource = await readFile(new URL('../services/media-cache.ts', import.meta.url), 'utf8');
const cacheUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(cacheSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`;
const source = (await readFile(new URL('../services/anilist.ts', import.meta.url), 'utf8')).replace("'./media-cache'", `'${cacheUrl}'`);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
});
const api = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const searchSource = await readFile(new URL('../services/title-search.ts', import.meta.url), 'utf8');
const searchCompiled = ts.transpileModule(searchSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { findSimilarTitles, rankTitles } = await import(`data:text/javascript;base64,${Buffer.from(searchCompiled).toString('base64')}`);

test('title search ranks punctuation variants, aliases, partial titles, and adjacent typos', async () => {
  const candidates = [{ id: '2', title: 'Berserk' }, { id: '1', title: 'Naruto' },
    { id: 'v1', title: 'Steins;Gate' }, { id: '3', title: 'Sousou no Frieren', synonyms: ['Frieren: Beyond Journey’s End'] }];
  for (const [term, id] of [['steins gate', 'v1'], ['frieren beyond', '3'], ['nartuo', '1'], ['bers', '2']]) {
    assert.equal(rankTitles(term, candidates)[0].title.id, id);
  }
  const requests = [];
  const matches = await findSimilarTitles('nartuo', async term => {
    requests.push(term);
    return term === 'nar' ? candidates : [];
  }, new AbortController().signal);
  assert.deepEqual(requests, ['nartuo', 'nar']);
  assert.deepEqual(matches.map(title => title.id), ['1']);
});

test('manga catalogue entries have separate IDs and open-ended ongoing progress', async t => {
  const ongoing = { id: 30013, type: 'MANGA', status: 'RELEASING', chapters: null, title: { english: 'One Piece' } };
  const complete = { id: 30011, type: 'MANGA', status: 'FINISHED', chapters: 700, title: { english: 'Naruto' } };
  const fetch = mockPayload(t, { data: { Page: { media: [ongoing, complete] }, Media: ongoing } });
  const results = await api.searchAniListManga('One Pi');
  assert.deepEqual(results.map(item => [item.id, item.mediaType, item.attributes.chapterCount]), [['manga:30013', 'manga', 0], ['manga:30011', 'manga', 700]]);
  assert.match(JSON.parse(fetch.mock.calls[0].arguments[1].body).query, /type: MANGA/);
  await api.getAniListMedia('manga:30013');
  assert.deepEqual(JSON.parse(fetch.mock.calls[1].arguments[1].body).variables, { id: 30013, type: 'MANGA' });
});

function mockTimeout(t) {
  let fire;
  let cleared = false;
  const handle = {};
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    assert.equal(delay, 15_000);
    fire = callback;
    return handle;
  });
  t.mock.method(globalThis, 'clearTimeout', value => {
    assert.equal(value, handle);
    cleared = true;
  });
  return { fire: () => fire(), get cleared() { return cleared; } };
}

function mockPayload(t, payload, { ok = true, status = 200 } = {}) {
  return t.mock.method(globalThis, 'fetch', async () => ({
    ok, status, json: async () => payload,
  }));
}

test('Discover shares its public request and reuses recent results', async t => {
  const fetch = mockPayload(t, { data: { trending: { media: [] } } });
  const first = api.getAniListDiscovery(3);
  const second = api.getAniListDiscovery(3);
  assert.deepEqual(await first, await second);
  await api.getAniListDiscovery(3);
  assert.equal(fetch.mock.callCount(), 1);
});

test('combined title search requests both media types and cancels when the caller changes queries', async t => {
  const caller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (_url, { body, signal }) => {
    const { query, variables } = JSON.parse(body);
    assert.match(query, /anime: Page[\s\S]+type: ANIME/);
    assert.match(query, /manga: Page[\s\S]+type: MANGA/);
    assert.deepEqual(variables, { search: 'Steins Gate', perPage: 20 });
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const search = api.searchAniListTitles('Steins Gate', 20, caller.signal);
  caller.abort();
  await assert.rejects(search, { name: 'AbortError' });
});

test('search keeps its timeout active through body parsing and maps results', async t => {
  const timer = mockTimeout(t);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://graphql.anilist.co');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body).variables, { search: 'Example', perPage: 7 });
    assert.ok(options.signal instanceof AbortSignal);
    return { ok: true, json: async () => {
      assert.equal(timer.cleared, false);
      return { data: { Page: { media: [{ id: 1, title: { english: 'Example' }, description: null }] } } };
    } };
  });
  const result = await api.searchAniList('Example', 7);
  assert.equal(result[0].id, 'anilist:1');
  assert.equal(result[0].attributes.canonicalTitle, 'Example');
  assert.equal(result[0].attributes.synopsis, '');
  assert.equal(timer.cleared, true);
});

for (const phase of ['headers', 'body']) {
  test(`timeout aborts stalled ${phase} and returns the friendly error`, async t => {
    const timer = mockTimeout(t);
    t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
      const stall = () => new Promise((_resolve, reject) => {
        assert.equal(timer.cleared, false);
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        timer.fire();
      });
      return phase === 'headers' ? stall() : { ok: true, json: stall };
    });
    await assert.rejects(api.searchAniList('Example'), error => {
      assert.match(error.message, /AniList took too long/);
      assert.equal(error.cause.name, 'AbortError');
      return true;
    });
    assert.equal(timer.cleared, true);
  });
}

for (const phase of ['fetch', 'json']) {
  test(`${phase} failures preserve the original error and clear the timer`, async t => {
    const timer = mockTimeout(t);
    const failure = new Error(`${phase} failed`);
    t.mock.method(globalThis, 'fetch', async () => {
      if (phase === 'fetch') throw failure;
      return { ok: true, json: async () => { throw failure; } };
    });
    await assert.rejects(api.searchAniList('Example'), error => error === failure);
    assert.equal(timer.cleared, true);
  });
}

test('GraphQL and HTTP failures reject and clear their timers', async t => {
  const timer = mockTimeout(t);
  const fetchMock = mockPayload(t, { errors: [{ message: 'Rate limited' }] });
  await assert.rejects(api.searchAniList('Example'), /Rate limited/);
  assert.equal(timer.cleared, true);
  fetchMock.mock.mockImplementation(async () => ({ ok: false, status: 503, json: async () => ({}) }));
  await assert.rejects(api.searchAniList('Example'), /AniList request failed \(503\)/);
});

function entry(id, overrides = {}) {
  return {
    media: { id, title: { english: `Anime ${id}` }, episodes: 12, genres: ['Drama'] },
    status: 'CURRENT', progress: 3, score: 8.5, notes: 'Public note', private: false,
    repeat: 2, startedAt: { year: 2025, month: 4, day: 6 }, updatedAt: 123,
    ...overrides,
  };
}

function collection(lists, type = 'anime') {
  return { data: { [type]: { user: { id: 9, name: 'Viewer' }, lists } } };
}

test('import deduplicates IDs across standard/custom lists and preserves mapped fields', async t => {
  const fetchMock = mockPayload(t, collection([
    { entries: [entry(1), entry(2, { status: 'COMPLETED' })] },
    { entries: [entry(1), entry(2, { status: 'COMPLETED' })] },
  ]));
  const result = await api.getAniListUserLists('Viewer', 'anime');
  const request = JSON.parse(fetchMock.mock.calls[0].arguments[1].body);
  assert.match(request.query, /type: ANIME/);
  assert.doesNotMatch(request.query, /type: MANGA/);
  assert.equal(result.user.name, 'Viewer');
  assert.deepEqual(result.entries.map(item => item.kitsuId), ['anilist:1', 'anilist:2']);
  const first = result.entries[0];
  assert.equal(first.status, 'watching');
  assert.equal(first.watchedEpisodes, 3);
  assert.equal(first.score, 8.5);
  assert.equal(first.notes, 'Public note');
  assert.equal(first.repeatCount, 2);
  assert.equal(first.startedAt, '2025-04-06');
  assert.equal(first.updatedAt, 123_000);
  assert.equal(result.entries[1].status, 'completed');
});

test('private imports are excluded even when a public duplicate comes first', async t => {
  mockPayload(t, collection([
    { entries: [entry(1, { notes: 'Must not leak' }), entry(2, { private: true, notes: 'Secret' })] },
    { entries: [entry(1, { private: true }), entry(3)] },
  ]));
  const result = await api.getAniListUserLists('Viewer', 'anime');
  assert.deepEqual(result.entries.map(item => item.kitsuId), ['anilist:3']);
  assert.doesNotMatch(JSON.stringify(result), /Must not leak|Secret/);
});

test('import skips missing media and tolerates empty or missing collections', async t => {
  const fetchMock = mockPayload(t, collection([{ entries: [entry(1, { media: null }), entry(2)] }, {}]));
  assert.deepEqual((await api.getAniListUserLists('Viewer', 'anime')).entries.map(item => item.kitsuId), ['anilist:2']);
  fetchMock.mock.mockImplementation(async () => ({ ok: true, json: async () => ({ data: { anime: null } }) }));
  assert.deepEqual(await api.getAniListUserLists('Viewer', 'anime'), { user: undefined, entries: [] });
});

test('manga-only import keeps chapter progress and leaves ongoing totals open', async t => {
  const fetchMock = mockPayload(t, collection([{ entries: [
    entry(30013, { media: { id: 30013, chapters: 1050, status: 'RELEASING', format: 'MANGA' }, progress: 750 }),
    entry(30011, { media: { id: 30011, chapters: 700, status: 'FINISHED', format: 'MANGA' }, status: 'COMPLETED', progress: 700 }),
  ] }], 'manga'));
  const { entries } = await api.getAniListUserLists('Viewer', 'manga');
  const request = JSON.parse(fetchMock.mock.calls[0].arguments[1].body);
  assert.match(request.query, /type: MANGA/);
  assert.doesNotMatch(request.query, /type: ANIME/);
  assert.deepEqual(entries.map(({ kitsuId, mediaType, status, watchedEpisodes, totalEpisodes }) =>
    [kitsuId, mediaType, status, watchedEpisodes, totalEpisodes]), [
    ['manga:30013', 'manga', 'watching', 750, 0],
    ['manga:30011', 'manga', 'completed', 700, 700],
  ]);
});

test('both lists are loaded in one request and an empty list still permits import', async t => {
  const { data: { anime } } = collection([{ entries: [entry(20)] }]);
  const { data: { manga } } = collection([{ entries: [entry(30011), entry(30012, { private: true })] }], 'manga');
  const payload = { data: { anime, manga } };
  const fetchMock = mockPayload(t, payload);
  assert.deepEqual((await api.getAniListUserLists('Viewer', 'both')).entries.map(item => item.kitsuId), ['anilist:20', 'manga:30011']);
  assert.equal(fetchMock.mock.calls.length, 1);
  const request = JSON.parse(fetchMock.mock.calls[0].arguments[1].body);
  assert.match(request.query, /anime: MediaListCollection\(userName: \$userName, type: ANIME\)/);
  assert.match(request.query, /manga: MediaListCollection\(userName: \$userName, type: MANGA\)/);
  assert.deepEqual(request.variables, { userName: 'Viewer' });
  manga.lists = [];
  assert.deepEqual((await api.getAniListUserLists('Viewer', 'both')).entries.map(item => item.kitsuId), ['anilist:20']);
});

test('romanization variants and initials match without another request', () => {
  assert.ok(rankTitles('shonen', [{ id:'1',title:'Shounen' }])[0].score >= 73);
  assert.ok(rankTitles('AOT', [{ id:'2',title:'Attack on Titan' }])[0].score >= 73);
});

test('ranking respects primary titles, native spelling, editions, and verified provider aliases',()=>{
  const titles=[
    {id:'anilist:80',title:'New series',synonyms:['The Story'],popularity:999},
    {id:'manga:2',title:'The Story',mediaType:'manga'},
    {id:'anilist:2',title:'The Story',mediaType:'anime'},
    {id:'kitsu:200',anilistId:2,title:'The Story',mediaType:'anime'},
    {id:'v1',title:'The Story Remastered',mediaType:'vn'},
  ];
  const ranked=rankTitles('the story',titles,new Map([['anilist:2',{}]]));
  assert.deepEqual(ranked.map(row=>row.title.id),['anilist:2','manga:2','anilist:80','v1']);
  const names=[{id:'1',title:'Psycho-Pass',titles:{native:'サイコパス'}},{id:'2',title:'サイコハス'}];
  assert.equal(rankTitles('サイコパス',names)[0].title.id,'1');
  assert.ok(rankTitles('pscyhopass',names)[0].score>=73);
  assert.ok(rankTitles('frierne bey',[{id:'3',title:'Frieren Beyond'}])[0].score>=73);
  assert.ok(rankTitles('Story S2',[{id:'5',title:'Story S20'}])[0].score<73);
  assert.ok(rankTitles('Story season 2',[{id:'4',title:'Story Season 3'}])[0].score<73);
});

test('related media skips missing and adult nodes',()=>{
  const media=api.mapAniListMedia({id:1,relations:{edges:[
    {node:null},{node:{id:3,isAdult:true}},{relationType:'SOURCE',node:{id:4,type:'MANGA'}}
  ]}});
  assert.deepEqual(media.attributes.relations.map(edge=>edge.media.id),['manga:4']);
});
