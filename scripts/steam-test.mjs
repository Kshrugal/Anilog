import { animeGame } from '../server/steam-media.mjs';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createAniLogServer } from '../server/index.mjs';
import { createSteamHandler, steamGames, steamSelection } from '../server/steam.mjs';

const testKey = 'fixture-key';
const projectId = 'steam-fixture';
const appId = 'fixture-app';
const steamId = '76561198000000001';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
let time = Date.parse('2026-12-11T12:00:00Z');
const json = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
const toSegment = data => Buffer.from(JSON.stringify(data)).toString('base64url');
function idToken(uid, provider = 'password') {
  const now = Math.floor(time / 1000);
  const data = toSegment({ alg: 'RS256', kid: 'abc123' }) + '.' +
    toSegment({ aud: projectId, iss: `https://securetoken.google.com/${projectId}`, sub: uid, firebase: { sign_in_provider: provider },
      iat: now, auth_time: now, exp: now + 1800 });
  return `${data}.${sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')}`;
}

let handler;
const server = createAniLogServer({ steam: (...args) => handler(...args) });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let savedLink = '';
let privateLibrary = false;
let upstreamRequests = 0;
const fetcher = async (url, options) => {
  const request = new URL(url);
  if (request.hostname === 'www.googleapis.com') return json({ abc123: publicKey.export({ type: 'spki', format: 'pem' }) });
  if (request.hostname === 'steamcommunity.com') {
    assert.equal(request.href, 'https://steamcommunity.com/openid/login');
    assert.equal(options.body.get('openid.mode'), 'check_authentication');
    return new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n');
  }
  if (request.hostname === 'firestore.googleapis.com') {
    assert.ok(request.pathname.endsWith('/artifacts/fixture-app/privateUsers/owner/journal/steam-connection-preview'));
    assert.match(options.headers.Authorization, /^Bearer /);
    return json({ fields: { link: { stringValue: savedLink } } });
  }
  assert.equal(request.hostname, 'api.steampowered.com');
  assert.equal(request.searchParams.get('key'), testKey);
  assert.equal(request.searchParams.get('steamid'), steamId);
  if (request.pathname.includes('/GetPlayerAchievements/')) {
    assert.equal(request.searchParams.get('appid'), '1902690');
    return json({ playerstats: { success: true, achievements: [
      { apiname: 'one', achieved: 1 }, { apiname: 'two', achieved: 0, name: 'Locked spoiler' },
      { apiname: 'one', achieved: 1 }, { apiname: 'invalid', achieved: 2 },
    ] } });
  }
  assert.equal(request.searchParams.get('include_played_free_games'), '1');
  upstreamRequests++;
  return json({ response: privateLibrary ? {} : { games: [{ appid: 1902690, name: 'Fate/Samurai Remnant', playtime_forever: 135 },{appid:2767030,name:'Marvel Rivals',playtime_forever:60},{appid:412020,name:'Metro Exodus',playtime_forever:99}] } });
};
handler = createSteamHandler({ origin, projectId, appId, connectionDoc: 'steam-connection-preview', apiKey: testKey, fetcher, now: () => time });

const request = (path, { uid = 'owner', token = idToken(uid), headers = {}, body, method = 'POST' } = {}) =>
  fetch(new URL(path, origin), { redirect: 'manual', method, headers: { Authorization: `Bearer ${token}`, Origin: origin, ...headers },
    body: body ? JSON.stringify(body) : undefined });
try {
  assert.equal((await request('/api/steam/connect', { token: idToken('guest', 'anonymous') })).status, 401);
  assert.equal((await request('/api/steam/connect', { headers: { Origin: 'https://example.test' } })).status, 403);
  const connect = await request('/api/steam/connect');
  assert.equal(connect.status, 200);
  const stateCookie = connect.headers.getSetCookie()[0].split(';')[0];
  assert.match(connect.headers.getSetCookie()[0], /HttpOnly; Secure; SameSite=Lax/);
  const destination = new URL((await connect.json()).url);
  const callback = new URL(destination.searchParams.get('openid.return_to'));
  const claimed = `https://steamcommunity.com/openid/id/${steamId}`;
  for (const [key, value] of Object.entries({
    ns: 'http://specs.openid.net/auth/2.0', mode: 'id_res', claimed_id: claimed, identity: claimed, op_endpoint: destination.origin + destination.pathname,
    return_to: callback.href, response_nonce: new Date(time).toISOString().replace('.000', '') + 'steam-fixture',
    signed: 'claimed_id,identity,op_endpoint,return_to,response_nonce',
  })) callback.searchParams.set('openid.' + key, value);
  assert.equal((await request(callback.href, { method: 'GET' })).headers.get('location'), '/profile?steam=error');
  const redirect = await request(callback.href, { method: 'GET', headers: { Cookie: stateCookie } });
  assert.equal(redirect.headers.get('location'), '/profile?steam=linked');
  const proof = redirect.headers.getSetCookie().find(value => value.startsWith('anilog_steam_proof=')).split(';')[0];
  assert.equal((await request('/api/steam/finish', { uid: 'other', headers: { Cookie: proof } })).status, 400);
  const linkResponse = await request('/api/steam/finish', { headers: { Cookie: proof } });
  const link = await linkResponse.json();
  assert.equal(link.steamId, steamId);
  savedLink = link.link;
  assert.equal((await request('/api/steam/library', { uid: 'other', body: { link: savedLink } })).status, 403);
  const response = await request('/api/steam/library', { body: { link: savedLink } });
  assert.deepEqual((await response.json()).games, [{ appId: 1902690, title: 'Fate/Samurai Remnant', minutes: 135 }]);
  const achievements = { link: savedLink, appId: 1902690 };
  assert.equal((await request('/api/steam/achievements', { uid: 'other', body: achievements })).status, 403);
  assert.equal((await request('/api/steam/achievements', { body: { ...achievements, appId: -1 } })).status, 400);
  assert.deepEqual(await (await request('/api/steam/achievements', { body: achievements })).json(), { unlocked: 1, total: 2 });
  assert.equal((await request('/api/steam/achievements', { body: achievements })).status, 429);
  assert.equal((await request('/api/steam/library', { body: { link: savedLink } })).status, 429);
  time += 60001;
  privateLibrary = true;
  assert.equal((await request('/api/steam/library', { body: { link: savedLink } })).status, 422);
  assert.equal(upstreamRequests, 2);
  time += 60001;
  const revoked = savedLink;
  savedLink = '';
  assert.equal((await request('/api/steam/library', { body: { link: revoked } })).status, 403);
  assert.equal(upstreamRequests, 2);
  handler = createSteamHandler();
  assert.deepEqual(await (await request('/api/steam/status', { method: 'GET' })).json(), { enabled: false });
  assert.equal((await request('/api/steam/connect')).status, 503);
  assert.deepEqual(steamGames({ response: { game_count: 0 } }), []);
  assert.deepEqual(steamGames({ response: { games: [{ appid: 10, name: 'First', playtime_forever: 1 }, { appid: 10, name: 'Latest', playtime_forever: 2 }, { appid: 5, playtime_forever: 100 }] } }), [{ appId: 10, title: 'Latest', minutes: 2 }]);
} finally {
  await new Promise(resolve => server.close(resolve));
}

const load = async filename => ts.transpile((await readFile(new URL(`../services/${filename}.ts`, import.meta.url), 'utf8'))
  .replace(/^import .*\n/gm, '').replace(/^export /gm, '').replace('import.meta.env.VITE_DEPLOY_ENV', "'preview'"),
{ target: ts.ScriptTarget.ES2022 });
const docs = new Map([
  ['journal/steam-connection-preview', { steamId, link: 'test-link', autoSync: true, imported: false }],
  ['journal/game:steam:1902690', { mediaType: 'game', title: 'Fate/Samurai Remnant', status: 'completed', completedAt: '2026-12-01', score: 9, notes: 'Keep this', platform: 'Switch', updatedAt: 1, playtimeMinutes: 200 }],
]);
const writes = [];
let journalQueries = 0;
let steamRows = [{ appId: 1902690, title: 'Fate/Samurai Remnant', minutes: 180 }, { appId: 601150, title: 'Devil May Cry 5', minutes: 240 }];
const snap = ref => ({ ref, id: ref.split('/').at(-1), data: () => docs.get(ref), exists: () => docs.has(ref) });
const store = (ref, payload) => { writes.push(ref); docs.set(ref, { ...docs.get(ref), ...payload }); };
const browserStore = new Map();
const service = runInNewContext((await load('tracking')) + '\n' + (await load('steam-history')) + '\n' + (await load('steam-playtime')) + '\n' + (await load('vn-journal')) + '\n' + (await load('steam-sync')) + '\n({ reviewOldImports, outdatedImport, untouchedImport, applySteamCleanup, readHistory, setHistory, recordHistory, restoreSteamConnection, keepSteamGame, syncSteamGames, steamImportGames, linkSteamNovel, savedNovelChoices, suggestNovels, mergeSteamPlaytime, totalSteamPlaytime });', {
  sharedGameFields:runInNewContext((await load('game-library'))+'\nsharedGameFields'),
  animeGame, localStorage: {getItem:k=>browserStore.get(k),setItem:(k,v)=>browserStore.set(k,v),removeItem:k=>browserStore.delete(k)},
  window:{dispatchEvent(){}}, Event,
  Date, crypto, TextEncoder, AbortSignal, fetch: async () => json({ games: steamRows }),
  getAuth: () => fakeAuth, gameTitle: (id, title) => ({ id, title }), sharedGames: () => 'sharedGames',
  arrayRemove: id => ({ id, remove: true }), arrayUnion: id => ({ id }),
  setDoc: (ref, { games }) => {
    const ids = new Set(docs.get(ref)?.games || []);
    if (games.remove) ids.delete(games.id); else ids.add(games.id);
    store(ref, { games: [...ids] });
  },
  collection: (_, path) => path.endsWith('/animeList') ? 'animeList' : 'journal', doc: (parent, path, id) => id ? `${path.endsWith('/animeList') ? 'animeList' : 'journal'}/${id}` : `${parent}/${path}`,
  query: (ref, filter) => ({ ref, filter }), where: (...args) => args,
  getDocsFromServer: async request => {
    if (request.ref === 'animeList') return { docs: [...docs.keys()].filter(key =>
      key.startsWith('animeList/') && docs.get(key).vnJournal?.steamPlaytime?.steamId === request.filter[2]).map(snap) };
    journalQueries++;
    return { docs: [...docs.keys()].filter(ref =>
      ref.startsWith('journal/game:') && (request.filter[0] === 'mediaType' || docs.get(ref).steamPlaytime?.steamId === request.filter[2])).map(snap) };
  },
  runTransaction: async (_, transaction) => transaction({ get: async ref => snap(ref), set: store, update: store, delete: ref => docs.delete(ref) }),
});
const fakeAuth = { currentUser: { uid: 'owner', getIdToken: async () => 'test-token' } };
const connection = docs.get('journal/steam-connection-preview');
const db = { app: {} };
const sync = games => service.syncSteamGames(db, appId, 'owner', connection, 'manual', games);
service.recordHistory('owner',[{id:'ignored',minutes:5}]);
assert.equal(browserStore.size,0,'private history defaults off');
service.setHistory('owner',true);
const selected = [{ appId: 1902690, title: 'Fate/Samurai Remnant', minutes: 135 }];
assert.equal(await sync(selected), 1);
let record = docs.get('journal/game:steam:1902690');
assert.equal(record.playtimeMinutes, 200);
assert.equal(record.steamPlaytime.minutes, 135);
assert.equal(record.steamPlaytime.mode, 'manual');
assert.equal(record.notes, 'Keep this');
assert.equal(record.completedAt, '2026-12-01');
assert.equal(await sync(selected), 0);
assert.equal(await service.syncSteamGames(db, appId, 'owner', connection, 'auto'), null);
docs.set('journal/steam-connection-preview', {
  ...docs.get('journal/steam-connection-preview'), lastSyncAt: Date.now() - 7 * 3600_000,
});
assert.equal(await service.syncSteamGames(db, appId, 'owner', connection, 'auto'), 1);
assert.equal(docs.has('journal/game:steam:601150'), false);
record = docs.get('journal/game:steam:1902690');
assert.equal(record.playtimeMinutes, 200);
assert.equal(record.steamPlaytime.minutes, 180);
assert.equal(service.totalSteamPlaytime({ ...record.steamPlaytime, mode: 'additional', manualMinutes: 60 }), 240);
const journalQueriesAfterSync = journalQueries;
steamRows = [...steamRows].reverse();
assert.equal(await sync(), 0);
assert.equal(journalQueries, journalQueriesAfterSync, 'unchanged playtime skips saved-game reads even if Steam reorders its response');
const lastFullSync = docs.get('journal/steam-connection-preview').lastSyncAt;
assert.equal(await sync(selected), 0, 'a stale import must not roll back tracked hours');
assert.equal(docs.get('journal/game:steam:1902690').steamPlaytime.minutes, 180);
assert.equal(docs.get('journal/steam-connection-preview').lastSyncAt, lastFullSync);
assert.equal(docs.get('journal/steam-connection-preview').libraryFingerprint, null, 'importing a review invalidates the previous snapshot');
assert.equal(await sync(), 0, 'full sync keeps the newer playtime');
assert.equal(docs.get('journal/game:steam:1902690').steamPlaytime.minutes, 180);
steamRows = steamRows.map(row => row.appId === 1902690 ? { ...row, minutes: 185 } : row);
assert.equal(await sync(), 1);
assert.equal(docs.get('journal/game:steam:1902690').steamPlaytime.minutes, 185);
assert.equal(docs.get('journal/game:steam:1902690').playtimeMinutes, 200, 'syncs preserve a manual override');
assert.ok(writes.every(path => path.startsWith('journal/') || path.startsWith('sharedGames/')));
assert.equal(await sync(steamRows.filter(row=>row.appId===601150)),1);
const imported=docs.get('sharedGames/game:steam:601150');
assert.equal(imported.playtimeMinutes,240);
assert.equal(imported.steamPlaytime,undefined);
assert.equal(imported.notes,undefined);
assert.equal(docs.get('journal/game:steam:601150').shareOnProfile,true);
assert.equal(service.steamImportGames([{ appId: 2396980 }, { appId: 1902690 }]).length, 1);

assert.equal(service.readHistory('owner').length,0,'imports and manual game overrides do not create minutes');
const novel = { appId: 303310, title: 'The House in Fata Morgana', minutes: 180 };
const vnPath = 'animeList/v12402';
const choice = id => service.savedNovelChoices([{ ...docs.get('animeList/' + id), id }])[0];
const linkNovel = () => service.linkSteamNovel(db, appId, 'owner', connection, novel, choice('v12402'));
await assert.rejects(linkNovel(), /Save this visual novel/);
docs.set(vnPath, { status: 'watching', watchedEpisodes: 20, vnPlaytimeHours: 2, notes: 'Private', score: 9 });
await linkNovel();
assert.equal(docs.get(vnPath).vnPlaytimeHours, 3);
assert.equal(docs.get(vnPath).vnJournal.baselineMinutes, 120);
assert.equal(docs.get(vnPath).watchedEpisodes, 20);
assert.equal(docs.get(vnPath).notes, 'Private');
assert.equal(docs.get(vnPath).score, 9);
assert.equal(docs.get('journal/game:steam:303310').linkedVnId, 'v12402');
const writesAfterLink = writes.length;
await linkNovel();
assert.equal(writes.length, writesAfterLink, 'linking the same playtime again does not rewrite the log');
steamRows = [...steamRows, { ...novel, minutes: 240 }];
assert.equal(await sync(), 0);
assert.equal(docs.get(vnPath).vnPlaytimeHours, 4);
const queriesAfterNovelSync = journalQueries;
steamRows = steamRows.map(row => row.appId === novel.appId ? { ...row, minutes: 360 } : row);
assert.equal(await sync(), 0);
assert.equal(docs.get(vnPath).vnPlaytimeHours, 6);
assert.equal(journalQueries, queriesAfterNovelSync, 'a VN-only change skips the Games query');
await assert.rejects(linkNovel(), /Newer Steam hours/);
assert.equal(docs.get(vnPath).vnPlaytimeHours, 6, 'an older Steam review does not roll back linked playtime');
const journal = docs.get(vnPath).vnJournal;
docs.set(vnPath, { ...docs.get(vnPath), vnPlaytimeHours: 2, vnJournal: { ...journal, steamPlaytime: { ...journal.steamPlaytime, include: false } } });
steamRows = steamRows.map(row => row.appId === novel.appId ? { ...row, minutes: 480 } : row);
await sync();
assert.equal(docs.get(vnPath).vnPlaytimeHours, 2, 'refresh respects the manual journal override');
assert.equal(docs.get(vnPath).vnJournal.steamPlaytime.minutes, 480);
const observations = service.readHistory('owner');
assert.equal(observations.reduce((n,r)=>n+r.minutes,0),180,'only two increases after initial VN linking, with no manual time');
assert.ok(observations.every(r=>r.id==='v12402'));
assert.equal(service.readHistory('visitor'),null);
service.setHistory('owner',false);
assert.equal(browserStore.size,0);
assert.ok(writes.every(path => path.startsWith('journal/') || path.startsWith('sharedGames/') || path === vnPath), 'Steam updates never write activity or Steam details to a public projection');
console.log('Steam access, silent game and visual novel sync, duplicate checks, and manual playtime checks passed.');

// A previously imported, shared release outside the built-in list.
const other = { appId: 5555555, title: 'Unknown Story REMASTERED', minutes: 4187 };
const path = 'animeList/v98765';
const gamePath = 'journal/game:steam:5555555';
docs.set(path, { title: 'Unknown Story', vnPlaytimeHours: 70, watchedEpisodes: 100, score: 10 });
docs.set(gamePath, { mediaType: 'game', shareOnProfile: true, notes: 'Keep', playtimeMinutes: 4187 });
docs.set('sharedGames/game:steam:5555555', { playtimeMinutes: 4187 });
const picked = choice('v98765');
assert.equal(service.suggestNovels([other], [picked], connection).get(other.appId), picked.id);
await assert.rejects(service.linkSteamNovel(db, appId, 'owner', connection, other), /choose a saved VN/);
assert.equal(docs.get(path).vnPlaytimeHours, 70);
await service.linkSteamNovel(db, appId, 'owner', connection, other, picked);
assert.equal(docs.get(path).vnPlaytimeHours, 4187 / 60);
assert.equal(docs.get(path).vnJournal.baselineMinutes, 4200);
assert.equal(docs.get(gamePath).notes, 'Keep');
assert.equal(docs.get(gamePath).hiddenFromStats, true);
assert.ok(!docs.has('sharedGames/game:steam:5555555'));
assert.equal(await sync([other]), 0);
steamRows.push({ ...other, minutes: 4190 });
await sync();
assert.equal(docs.get(path).vnPlaytimeHours, 4190 / 60);
await assert.rejects(service.linkSteamNovel(db, appId, 'owner', connection, other, picked), /journal changed/);
await service.linkSteamNovel(db, appId, 'owner', connection, other, choice('v98765'), true);
assert.equal(docs.get(path).vnPlaytimeHours, 70);
assert.equal(docs.get(path).vnJournal.steamPlaytime, undefined);
assert.equal(docs.get(gamePath).linkedVnId, null);
assert.equal(docs.get(gamePath).shareOnProfile, false);
assert.equal(docs.get(gamePath).hiddenFromStats, true);

const index = runInNewContext((await load('steam-vns')) + '\n({ steamVnIds, steamVnSearch });', {
  crypto, TextEncoder, AbortSignal, fetch: async path => json(JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'))),
});
const releases = await index.steamVnIds();
for (const [app, vn] of Object.entries({ 2396980: 'v11', 2396990: 'v50', 2052410: 'v777', 303310: 'v12402', 698780: 'v21905', 412830: 'v2002' })) {
  const row = { appId: Number(app), title: 'Localized title', minutes: 1 };
  assert.equal(service.suggestNovels([row], [], {}, releases).get(row.appId), vn, 'empty VN library');
  assert.equal(await index.steamVnSearch('https://store.steampowered.com/app/' + app + '/Title/'), vn);
}
for (const id of [1902690, 1372280, 622220, 511680, 411370, 1245620]) assert.equal(releases[id], undefined);
assert.equal(await index.steamVnSearch('Fate/hollow ataraxia REMASTERED'), 'v50');
assert.equal(await index.steamVnSearch('Doki Doki Literature Club!'), 'v21905');
assert.equal(await index.steamVnSearch('Fate/EXTELLA LINK'), undefined);
assert.equal(await index.steamVnSearch('https://example.com/app/2396990'), undefined);
console.log('Steam release classification, game exclusions and VN search passed.');

const preference = 'journal/steam-classification-' + steamId;
docs.delete(preference);
await service.keepSteamGame(db, appId, 'owner', steamId, 698780, true);
await service.keepSteamGame(db, appId, 'owner', steamId, 698780, true);
assert.deepEqual(docs.get(preference).games, [698780]);
await service.keepSteamGame(db, appId, 'owner', steamId, 698780, false);
assert.deepEqual(docs.get(preference).games, []);

const release = { appId: 698780, title: 'Doki Doki Literature Club!', minutes: 79 };
const details = { id: 'v21905', title: release.title, imageUrl: '', gameRevision: 99 };
const legacy = 'journal/game:steam:698780';
docs.set(legacy, { title: release.title, mediaType: 'game', playtimeMinutes: 130, score: 8.5, status: 'completed',
  notes: 'Private', shareOnProfile: true, updatedAt: 99 });
docs.set('sharedGames/game:steam:698780', { playtimeMinutes: 130 });
const alternate = 'journal/game:steam:1388880';
docs.set(alternate, { mediaType: 'game', steamPlaytime: { steamId, minutes: 60 }, playtimeMinutes: 60, score: 9, notes: 'Archive me', shareOnProfile: true });
docs.set('sharedGames/game:steam:1388880', { playtimeMinutes: 60 });
const convert = revision => service.linkSteamNovel(db, appId, 'owner', connection, release,
  { ...details, minutes: 0, revision: 0 }, false, { ...details, gameRevision: revision }, [1388880]);
await assert.rejects(convert(98), /changed/);
await convert(99);
assert.equal(docs.get(alternate).linkedVnId, 'v21905');
assert.equal(docs.get(alternate).notes, 'Archive me');
assert.equal(docs.get(alternate).hiddenFromStats, true);
assert.ok(!docs.has('sharedGames/game:steam:1388880'));
const converted = docs.get('animeList/v21905');
assert.equal(converted.vnJournal.baselineMinutes, 130);
assert.equal(converted.vnPlaytimeHours, 79 / 60);
assert.equal(converted.score, 8.5);
assert.equal(converted.notes, 'Private');
assert.equal(converted.watchedEpisodes, 100);
assert.equal(docs.get(legacy).hiddenFromStats, true);
assert.ok(!docs.has('sharedGames/game:steam:698780'));
await assert.rejects(convert(99), /changed/);
await assert.rejects(service.linkSteamNovel(db, appId, 'owner', connection, { ...release, appId: 1388880 }, choice('v21905')), /different release/);
const restore = id => service.restoreSteamConnection(db, appId, 'owner', { ...connection, steamId: id }, true);
docs.delete('journal/steam-connection-preview');
assert.equal(await restore('76561198000000002'), 0, 'do not resume another Steam account');
assert.equal(await restore(steamId), 2);
const restored = docs.get('journal/steam-connection-preview');
assert.equal(restored.novelLinks[698780], 'v21905');
assert.equal(restored.imported, true);
assert.equal(restored.novelLinks[303310], 'v12402');
steamRows.push({ ...release, minutes: 114 });
await sync();
assert.equal(docs.get('animeList/v21905').vnPlaytimeHours, 114 / 60);
assert.equal(docs.get(vnPath).vnPlaytimeHours, 2, 'manual override survives reconnect');
steamRows = steamRows.map(row => row.appId === release.appId ? release : row);
await sync();
assert.equal(docs.get('animeList/v21905').vnPlaytimeHours, 114 / 60, 'stale snapshot cannot undo a newer sync');
console.log('Reconnect, classification preferences, conversion, manual hours and duplicate editions passed.');
const foreignConnection = { ...connection, steamId: '76561198000000002' };
await restore(foreignConnection.steamId);
await assert.rejects(service.linkSteamNovel(db, appId, 'owner', foreignConnection, release, choice('v21905'), true), /original Steam account/);
await restore(steamId);
const fresh = { appId: 2396990, title: 'Example release', minutes: 60 };
const freshChoice = { id: 'v50', title: fresh.title, minutes: 0, revision: 0 };
await service.linkSteamNovel(db, appId, 'owner', connection, fresh, freshChoice, false, { ...freshChoice, imageUrl: '', gameRevision: 0 });
assert.equal(docs.get('animeList/v50').vnPlaytimeHours, 1);
assert.equal(docs.get('animeList/v50').mediaType, 'vn');
assert.equal(docs.get('journal/game:steam:2396990').linkOnly, true);
await service.linkSteamNovel(db, appId, 'owner', connection, fresh, choice('v50'), true);
assert.ok(!docs.has('journal/game:steam:2396990'));
assert.equal(docs.get('animeList/v50').vnPlaytimeHours, 0);

await service.linkSteamNovel(db, appId, 'owner', connection, release, choice('v21905'), true);
assert.equal(docs.get(alternate).linkedVnId, null);
assert.equal(docs.get(alternate).shareOnProfile, false);
assert.equal(docs.get(alternate).score, 9);
assert.equal(docs.get(alternate).playtimeMinutes, 60);

const selection=steamSelection([{appId:1372280,title:'Localized'},{appId:622220,title:'Localized'},
  {appId:511680,title:'Localized'},{appId:698780,title:'Localized'},{appId:5555555,title:'Unlisted'},
  {appId:412020,title:'Metro Exodus'},{appId:2767030,title:'Marvel Rivals'},
  {appId:88888881,title:'ONE PIECE: World Seeker'},{appId:88888882,title:'An unrelated anime skin'}],
  {5555555:{stringValue:'v98765'}});
assert.deepEqual(selection.map(r=>r.appId),[1372280,622220,511680,698780,5555555,88888881]);
assert.equal(selection[3].novelId,'v21905');
assert.equal(selection[4].novelId,'v98765');
assert.equal(service.steamImportGames([...selection,{appId:412020,title:'Metro Exodus'}]).length,4);
for(const [key,id] of Object.entries(releases)) {
  assert.equal(steamSelection([{appId:Number(key),title:'Localized'}])[0]?.novelId,id);
}
console.log('Steam anime filtering, manual links and full VNDB release index passed.');

const proof=docs.get('journal/steam-connection-preview');
const obsolete={id:'game:steam:412020',title:'Metro Exodus',mediaType:'game',platform:'Steam',status:'paused',playtimeMinutes:99,updatedAt:111,steamPlaytime:{steamId:proof.steamId,minutes:99,manualMinutes:0,mode:'steam'}};
assert.ok(service.outdatedImport(obsolete,proof,releases));
assert.ok(service.untouchedImport(obsolete));
for (const edit of [{notes:'mine'},{score:7},{shareOnProfile:true},{moments:[{}]},{steamPlaytime:{...obsolete.steamPlaytime,mode:'manual'}}]) assert.ok(!service.untouchedImport({...obsolete,...edit}));
for (const edit of [{id:'game:steam:1372280'},{id:'game:steam:698780'},{linkedVnId:'v11'},{steamPlaytime:null},{steamPlaytime:{steamId:'other'}}]) assert.ok(!service.outdatedImport({...obsolete,...edit},proof,releases));
const reviewed={...obsolete,shareOnProfile:true};
docs.set('journal/'+reviewed.id,reviewed);
docs.set('sharedGames/'+reviewed.id,{title:reviewed.title});
const reviewRows=await service.reviewOldImports(db,appId,'owner',proof,releases);
assert.ok(reviewRows.some(row=>row.id===reviewed.id));
assert.ok(!reviewRows.some(row=>row.id==='game:steam:1902690'));
const clean=(entry,account=proof)=>service.applySteamCleanup(db,appId,'owner',account,[entry],releases,'remove');
await assert.rejects(clean(reviewed,{...proof,link:'old'}));
assert.equal(await clean({...reviewed,updatedAt:110}),0);
assert.ok(docs.has('journal/'+reviewed.id));
assert.equal(await clean(reviewed),1);
assert.ok(!docs.has('journal/'+reviewed.id)&&!docs.has('sharedGames/'+reviewed.id));
console.log('Steam cleanup ownership, protected VNs, stale edits and shared removal passed.');

const guessed={appId:99999991,title:'The House in Fata Morgana',minutes:60};
const possible=steamSelection([guessed, {appId:412020,title:'Metro Exodus'}, {appId:2767030,title:'Marvel Rivals'}],{},true);
assert.deepEqual(possible,[{...guessed,suggestedVnId:'v12402'}]);
assert.deepEqual(steamSelection([guessed]),[]);
assert.equal(service.steamImportGames(possible).length,0);
assert.equal(service.suggestNovels(possible,[],proof,{}).get(guessed.appId),'v12402');
assert.equal(steamSelection([guessed],{[guessed.appId]:{stringValue:'v123'}})[0].novelId,'v123');
assert.ok(!animeGame({appId:999999,title:'Persona 5 Original Soundtrack'}));
assert.ok(!animeGame({appId:999999,title:'One Piece Artbook'}));
assert.ok(!animeGame({appId:999999,title:'Persona 5 Demo'}));
assert.ok(animeGame({appId:999999,title:'MELTY BLOOD: TYPE LUMINA'}));
const automatic={...reviewed,profileShareSource:'automatic'};
assert.equal(service.untouchedImport(automatic),true);
assert.equal(service.untouchedImport({...automatic,profileShareSource:'manual'}),false);
assert.equal(service.untouchedImport({...automatic,steamCleanupKept:true}),false);
const custom={...automatic,notes:'Save this',score:9,moments:[{text:'Memory'}],steamPlaytime:{...automatic.steamPlaytime,mode:'manual',manualMinutes:249},playtimeMinutes:249};
const apply=(row,action)=>service.applySteamCleanup(db,appId,'owner',proof,[row],releases,action);
const privateKeyPath='journal/'+custom.id, sharedKeyPath='sharedGames/'+custom.id;
docs.set(privateKeyPath,custom);
docs.set(sharedKeyPath,{title:custom.title});
assert.equal(service.untouchedImport(custom),false);
for (const edit of [{notes:''},{playtimeMinutes:0},{moments:[]},{shareOnProfile:false},
  {steamPlaytime:{...custom.steamPlaytime,mode:'steam'}}]) {
  assert.equal(await apply({...custom,...edit},'remove'),0,'stale cleanup cannot erase changes');
}
assert.equal(await apply(custom,'keep'),1);
assert.equal(docs.get(privateKeyPath).steamCleanupKept,true);
assert.ok(docs.has(sharedKeyPath));
assert.equal(await apply(custom,'remove'),0,'an earlier review cannot remove a newly kept game');
const savedCopy=docs.get(privateKeyPath);
assert.equal(await apply(savedCopy,'hide'),1);
const hiddenCopy=docs.get(privateKeyPath);
assert.equal(hiddenCopy.hiddenFromStats,true);
assert.equal(hiddenCopy.shareOnProfile,false);
assert.equal(docs.has(sharedKeyPath),false);
for (const key of ['score','notes','moments','playtimeMinutes','steamPlaytime']) assert.deepEqual(hiddenCopy[key],custom[key]);
assert.equal(await apply(savedCopy,'remove'),0);
assert.equal(await apply({...hiddenCopy,id:'game:steam:698780'},'hide'),0);
assert.ok(!writes.some(path=>path.includes('activity')));
console.log('Steam title suggestions, cleanup choices, hidden logs and stale decisions passed.');
