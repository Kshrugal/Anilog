import { readFileSync, existsSync } from 'node:fs';
import { animeGame } from './steam-media.mjs';
import { createHash, createHmac, randomBytes, timingSafeEqual, verify as verifySignature } from 'node:crypto';

const steamLogin = 'https://steamcommunity.com/openid/login';
const openidNamespace = 'http://specs.openid.net/auth/2.0';
const steamIdentity = /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
const googleCertificates = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const cookieOptions = 'Path=/api/steam/; HttpOnly; Secure; SameSite=Lax';
const maxBody = 8 * 1024;
const nonceMaxAge = 10 * 60_000;
const minute = 60_000;

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const jsonResponse = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
};

function cookie(req, name) {
  return (req.headers.cookie || '').split(';').map(item => item.trim()).find(item => item.startsWith(name + '='))?.slice(name.length + 1);
}

async function readJson(req) {
  let bytes = 0;
  const parts = [];
  for await (const part of req) {
    bytes += part.length;
    if (bytes > maxBody) throw new RequestError(413, 'Request is too large.');
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); }
  catch { throw new RequestError(400, 'Invalid request.'); }
}

function decode(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

function releaseIndex(name) {
  const source = new URL('../public/steam-vn-' + name + '.json', import.meta.url);
  const built = new URL('../dist/steam-vn-' + name + '.json', import.meta.url);
  return JSON.parse(readFileSync(existsSync(source) ? source : built, 'utf8')).data;
}
const releases = releaseIndex('ids');
let releaseNames;

// Exact, unambiguous VNDB title aliases are suggestions only. Never infer a link or
// use title-only matches in playtime sync, game selection or edition archiving.
function suggestedNovel(title) {
  const key = title.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (key.length < 10) return;
  releaseNames ??= releaseIndex('aliases');
  return releaseNames[createHash('sha256').update(key).digest('hex').slice(0,24)];
}

export function steamSelection(rows,links={},review=false) {
  return rows.flatMap(row=>{
    const id=links[row.appId]?.stringValue || releases[row.appId];
    if (/^v[1-9]\d*$/.test(id)) return [{...row,novelId:id}];
    if (animeGame(row)) return [row];
    const suggestedVnId = review && suggestedNovel(row.title);
    return suggestedVnId ? [{...row, suggestedVnId}] : [];
  });
}

export function steamGames(payload) {
  const result = payload?.response;
  if (!Array.isArray(result?.games) && result?.game_count !== 0) {
    throw new RequestError(422, 'Steam couldn’t share your library. Make Game details public in Steam and try again.');
  }
  const games = new Map();
  for (const row of result.games || []) {
    if (!Number.isInteger(row?.appid) || row.appid <= 0 || row.appid > 4294967295) continue;
    if (typeof row.name !== 'string' || !row.name.trim()) continue;
    if (!Number.isSafeInteger(row.playtime_forever) || row.playtime_forever < 0 || row.playtime_forever > 6_000_000) continue;
    games.set(row.appid, { appId: row.appid, title: row.name.trim().slice(0, 160), minutes: row.playtime_forever });
  }
  return [...games.values()];
}

function achievementSummary(payload) {
  const stats = payload?.playerstats;
  if (stats?.success !== true) throw new RequestError(422, 'Steam did not share achievements for this game. Check your Steam Game details visibility.');
  const achievements = new Map();
  for (const row of Array.isArray(stats.achievements) ? stats.achievements : []) {
    if (typeof row?.apiname !== 'string' || !row.apiname || (row.achieved !== 0 && row.achieved !== 1)) continue;
    achievements.set(row.apiname, row.achieved);
  }
  let unlocked = 0;
  for (const value of achievements.values()) unlocked += value;
  return { unlocked, total: achievements.size };
}

export function createSteamHandler({ origin, projectId, appId, connectionDoc = 'steam-connection', apiKey, fetcher = fetch, now = Date.now } = {}) {
  const enabled = Boolean(origin && projectId && appId && apiKey);
  const hmac = value => createHmac('sha256', apiKey).update('anilog steam session v1\0').update(value).digest();
  const seal = data => {
    const body = Buffer.from(JSON.stringify(data)).toString('base64url');
    return `${body}.${hmac(body).toString('base64url')}`;
  };
  function unseal(value, purpose) {
    try {
      const [body, signature, extra] = value.split('.');
      const mac = Buffer.from(signature, 'base64url');
      if (extra !== undefined || mac.length !== 32 || !timingSafeEqual(mac, hmac(body))) return null;
      const data = decode(body);
      return data.origin === origin && data.purpose === purpose && (!data.expires || data.expires >= now()) ? data : null;
    } catch { return null; }
  }

  let certificates = {}, certificatesExpire = 0, loadingCertificates;
  async function refreshCertificates() {
    if (!loadingCertificates) loadingCertificates = (async () => {
      const response = await fetcher(googleCertificates, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('Could not fetch identity certificates');
      certificates = await response.json();
      const age = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') || '')?.[1] || 300);
      certificatesExpire = now() + Math.min(age, 86400) * 1000;
    })().finally(() => { loadingCertificates = undefined; });
    await loadingCertificates;
  }
  async function authenticate(req) {
    try {
      const raw = /^Bearer ([A-Za-z0-9_.-]{1,4096})$/.exec(req.headers.authorization || '')?.[1] || '';
      const [headerPart, payloadPart, signature, extra] = raw.split('.');
      if (!signature || extra !== undefined) throw new Error();
      const header = decode(headerPart);
      const payload = decode(payloadPart);
      const current = Math.floor(now() / 1000);
      if (header.alg !== 'RS256' || !/^[a-f0-9]{1,128}$/i.test(header.kid) ||
        payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}` ||
        !payload.firebase?.sign_in_provider || payload.firebase.sign_in_provider === 'anonymous' ||
        typeof payload.sub !== 'string' || !payload.sub.length || payload.sub.length > 128 ||
        !Number.isInteger(payload.exp) || payload.exp <= current || !Number.isInteger(payload.iat) || payload.iat > current ||
        !Number.isInteger(payload.auth_time) || payload.auth_time > current) throw new Error();
      if (certificatesExpire <= now()) await refreshCertificates();
      const cert = Object.hasOwn(certificates, header.kid) ? certificates[header.kid] : null;
      if (!cert || !verifySignature('RSA-SHA256', Buffer.from(headerPart + '.' + payloadPart), cert, Buffer.from(signature, 'base64url'))) throw new Error();
      return payload.sub;
    } catch { throw new RequestError(401, 'Sign in to AniLog to connect Steam.'); }
  }

  const attempts = new Map();
  function limit(uid, path) {
    const current = now();
    for (const [user, expiry] of attempts) if (expiry <= current) attempts.delete(user);
    const key = JSON.stringify([uid, path]);
    if (attempts.has(key) || attempts.size >= 300) {
      throw new RequestError(429, path === 'library' ? 'Steam was checked recently. Try again in a minute.' : 'Wait a few seconds before loading more achievements.');
    }
    attempts.set(key, current + (path === 'library' ? minute : 5000));
  }
  const redirectSettings = (res, status, cookies) => {
    res.writeHead(303, { Location: `/profile?steam=${status}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': cookies });
    res.end();
  };
  const clearState = `anilog_steam_state=; Max-Age=0; ${cookieOptions}`;

  async function callback(req, res, url) {
    const fields = url.searchParams;
    const state = fields.get('state');
    const verifiedState = state === cookie(req, 'anilog_steam_state') && unseal(state, 'state');
    try {
      if (!verifiedState || fields.size !== new Set(fields.keys()).size) throw new Error();
      if (fields.get('openid.mode') === 'cancel') return redirectSettings(res, 'cancelled', clearState);
      const id = steamIdentity.exec(fields.get('openid.claimed_id') || '')?.[1];
      const signed = (fields.get('openid.signed') || '').split(',');
      const nonce = fields.get('openid.response_nonce') || '';
      const nonceTime = Date.parse(nonce.slice(0, 20));
      const expectedReturn = `${origin}/api/steam/callback?state=${encodeURIComponent(state)}`;
      if (!id || fields.get('openid.claimed_id') !== fields.get('openid.identity') ||
        fields.get('openid.ns') !== openidNamespace || fields.get('openid.mode') !== 'id_res' ||
        fields.get('openid.op_endpoint') !== steamLogin || fields.get('openid.return_to') !== expectedReturn ||
        !['claimed_id', 'identity', 'op_endpoint', 'return_to', 'response_nonce'].every(key => signed.includes(key)) ||
        !Number.isFinite(nonceTime) || Math.abs(now() - nonceTime) > nonceMaxAge) throw new Error();
      const body = new URLSearchParams([...fields].filter(([key]) => key.startsWith('openid.')));
      body.set('openid.mode', 'check_authentication');
      const verified = await fetcher(steamLogin, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!verified.ok || !(await verified.text()).split(/\r?\n/).includes('is_valid:true')) throw new Error();
      const proof = seal({ purpose: 'proof', uid: verifiedState.uid, steamId: id, nonce: verifiedState.nonce, expires: now() + nonceMaxAge, origin });
      redirectSettings(res, 'linked', [clearState, `anilog_steam_proof=${proof}; Max-Age=600; ${cookieOptions}`]);
    } catch { redirectSettings(res, 'error', clearState); }
  }

  return async function handleSteam(req, res, url) {
    try {
      const path = url.pathname.slice('/api/steam/'.length);
      if (path === 'status' && req.method === 'GET') return jsonResponse(res, 200, { enabled });
      if (!enabled) throw new RequestError(503, 'Steam linking is awaiting configuration.');
      if (req.headers.host !== new URL(origin).host) throw new RequestError(403, 'Open AniLog at its configured address to use Steam.');
      if (path === 'callback' && req.method === 'GET') return await callback(req, res, url);
      if (!['connect', 'finish', 'library', 'achievements'].includes(path)) throw new RequestError(404, 'Steam endpoint not found.');
      if (req.method !== 'POST' || req.headers.origin !== origin) throw new RequestError(403, 'Open AniLog to use Steam.');
      const uid = await authenticate(req);
      if (path === 'connect') {
        const state = seal({ purpose: 'state', uid, nonce: randomBytes(24).toString('base64url'), expires: now() + nonceMaxAge, origin });
        const destination = new URL(steamLogin);
        destination.search = new URLSearchParams({
          'openid.ns': openidNamespace, 'openid.mode': 'checkid_setup',
          'openid.return_to': `${origin}/api/steam/callback?state=${encodeURIComponent(state)}`, 'openid.realm': origin + '/',
          'openid.identity': openidNamespace + '/identifier_select', 'openid.claimed_id': openidNamespace + '/identifier_select',
        }).toString();
        res.setHeader('Set-Cookie', `anilog_steam_state=${state}; Max-Age=600; ${cookieOptions}`);
        return jsonResponse(res, 200, { url: destination.toString() });
      }
      if (path === 'finish') {
        const proof = unseal(cookie(req, 'anilog_steam_proof'), 'proof');
        if (proof?.uid !== uid) throw new RequestError(400, 'Steam sign-in expired. Connect again from Settings.');
        res.setHeader('Set-Cookie', `anilog_steam_proof=; Max-Age=0; ${cookieOptions}`);
        return jsonResponse(res, 200, { steamId: proof.steamId, link: seal({ purpose: 'link', uid, steamId: proof.steamId, nonce: proof.nonce, origin }) });
      }
      const { link, appId: gameId, review } = await readJson(req) || {};
      const connection = unseal(link, 'link');
      if (connection?.uid !== uid || !/^\d{17}$/.test(connection.steamId)) throw new RequestError(403, 'Reconnect your Steam account to refresh playtime.');
      if (path === 'achievements' && (!Number.isInteger(gameId) || gameId <= 0 || gameId > 4294967295)) throw new RequestError(400, 'Select a Steam game.');
      limit(uid, path);
      const record = ['artifacts', appId, 'privateUsers', uid, 'journal', connectionDoc].map(encodeURIComponent).join('/');
      const linkedRecord = await fetcher(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${record}`, {
        headers: { Authorization: req.headers.authorization },
        signal: AbortSignal.timeout(7000), redirect: 'error',
      });
      if (linkedRecord.status === 404 || linkedRecord.status === 403) throw new RequestError(403, 'This Steam account is no longer linked.');
      if (!linkedRecord.ok) throw new RequestError(502, 'Could not check your Steam connection. Try again.');
      const fields=(await linkedRecord.json()).fields;
      if (fields?.link?.stringValue !== link) throw new RequestError(403, 'This Steam account is no longer linked.');
      if (path === 'achievements') {
        const endpoint = new URL('https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/');
        endpoint.search = new URLSearchParams({ key: apiKey, steamid: connection.steamId, appid: String(gameId) }).toString();
        const response = await fetcher(endpoint, { signal: AbortSignal.timeout(10000), redirect: 'error' });
        if (response.status === 400 || response.status === 403 || response.status === 404) {
          throw new RequestError(422, 'Steam did not share achievements for this game. It may have none, or your Game details may be private.');
        }
        if (!response.ok) throw new RequestError(502, 'Steam couldn’t load achievements. Try again later.');
        return jsonResponse(res, 200, achievementSummary(await response.json()));
      }
      const endpoint = new URL('https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/');
      endpoint.search = new URLSearchParams({ key: apiKey, steamid: connection.steamId, include_appinfo: '1', include_played_free_games: '1', format: 'json' }).toString();
      const owned = await fetcher(endpoint, { signal: AbortSignal.timeout(12000), redirect: 'error' });
      if (owned.status === 429) throw new RequestError(429, 'Steam is busy. Try again later.');
      if (!owned.ok) throw new RequestError(502, 'Steam couldn’t load your games. Try again later.');
      const rows = steamGames(await owned.json());
      const games = steamSelection(rows, fields.novelLinks?.mapValue?.fields, review === true);
      return jsonResponse(res, 200, { games, skipped: rows.length - games.length });
    } catch (error) {
      return jsonResponse(res, error instanceof RequestError ? error.status : 502, { error: error instanceof RequestError ? error.message : 'Steam is temporarily unavailable.' });
    }
  };
}
