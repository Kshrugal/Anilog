// node scripts/build-steam-vns.mjs /path/to/extracted/db YYYY-MM-DD
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const [, , root, date] = process.argv;
if (!root || !/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('Provide VNDB db directory and snapshot date');
function* rows(table) {
  for (const line of readFileSync(join(root, table), 'utf8').split('\n')) if (line) yield line.split('\t');
}
const steam = new Map();
for (const [id, site, value] of rows('extlinks')) if (site === 'steam' && /^[1-9]\d*$/.test(value)) steam.set(id, value);
const apps = new Map();
for (const [release, link] of rows('releases_extlinks')) {
  if (!steam.has(link)) continue;
  if (!apps.has(release)) apps.set(release, new Set());
  apps.get(release).add(steam.get(link));
}
const fields = readFileSync(join(root, 'releases.header'), 'utf8').trim().split('\t');
const official = new Set();
for (const row of rows('releases')) {
  if (apps.has(row[0]) && row[fields.indexOf('patch')] === 'f' && row[fields.indexOf('official')] === 't') official.add(row[0]);
}
const novels = new Map(), full = new Map();
for (const [release, vn, type] of rows('releases_vn')) {
  for (const app of apps.get(release) || []) {
    if (!novels.has(app)) novels.set(app, new Set());
    novels.get(app).add(vn);
    if (type === 'complete' && official.has(release)) full.set(release, vn);
  }
}
// VNDB also lists games with VN story modes. Skip prominent action,
// fighting, shooter, strategy, RPG and rhythm gameplay (average vote >= 2).
const genres = new Set(['g31', 'g37', 'g38', 'g33', 'g35', 'g347']);
const votes = new Map();
for (const [, tag, vn, , vote, , ignored] of rows('tags_vn')) {
  if (!genres.has(tag) || ignored !== 'f') continue;
  const key = vn + ':' + tag;
  votes.set(key, (votes.get(key) || 0) + Number(vote) - 2);
}
const hybrids = new Set([...votes].filter(([, score]) => score >= 0).map(([key]) => key.split(':')[0]));
const ids = {}, aliases = new Map();
for (const [release, vn] of full) {
  for (const app of apps.get(release)) if (!hybrids.has(vn) && novels.get(app).size === 1) ids[app] = vn;
}
// Index exact release names without distributing a plaintext list of adult titles.
function addNames(vn, names) {
  for (const name of names) {
    const key = name.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (key.length < 4) continue;
    const hash = createHash('sha256').update(key).digest('hex').slice(0, 24);
    aliases.set(hash, aliases.has(hash) && aliases.get(hash) !== vn ? null : vn);
  }
}
const supported = new Set(Object.values(ids));
for (const [release, , machine, ...names] of rows('releases_titles')) {
  if (machine === 'f' && supported.has(full.get(release)) && [...apps.get(release)].some(app => ids[app])) addNames(full.get(release), names);
}
for (const [vn, , original, ...names] of rows('vn_titles')) {
  if (original === 't' && supported.has(vn)) addNames(vn, names);
}
const source = { source: 'https://dl.vndb.org/dump/', date, license: 'https://opendatacommons.org/licenses/odbl/1-0/', contents: 'https://opendatacommons.org/licenses/dbcl/1-0/' };
for (const [name, data] of Object.entries({ ids, aliases: Object.fromEntries([...aliases].filter(([, v]) => v)) })) {
  if (!Object.keys(data).length) throw new Error('Empty VNDB index');
  writeFileSync(new URL('../public/steam-vn-' + name + '.json', import.meta.url), JSON.stringify({ ...source, data }) + '\n');
  console.log(name, Object.keys(data).length);
}
