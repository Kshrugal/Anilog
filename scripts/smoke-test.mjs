import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createAniLogServer } from '../server/index.mjs';
import { createSteamHandler } from '../server/steam.mjs';

const host = '127.0.0.1';
const port = 4173;
const server = createAniLogServer({ steam: createSteamHandler() });
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, host, resolve);
});

try {
  const assets = await readdir(new URL('../dist/assets', import.meta.url));
  // Keep secondary analytics off the initial path and flag large regressions in CI.
  for (const [group,budget] of [['index',70],['Pages',113],['Analytics',32]]) {
    const file=assets.find(name=>name.startsWith(group+'-') && name.endsWith('.js'));
    assert.ok(file,group+' should have a separate bundle');
    const bytes=gzipSync(await readFile(new URL('../dist/assets/'+file,import.meta.url))).length;
    assert.ok(bytes<=budget*1024,group+' exceeds '+budget+' KiB gzipped');
    console.log(group+' gzip '+(bytes/1024).toFixed(1)+' KiB');
  }
  const worker=await fetch('http://'+host+':'+port+'/offline-worker.js');
  assert.match(worker.headers.get('content-type'),/javascript/);
  assert.match(await worker.text(),/anilog-shell-v1/);
  const stylesheet = await readFile(new URL(`../dist/assets/${assets.find(name => /^index-.*\.css$/.test(name))}`, import.meta.url), 'utf8');
  for (const selector of ['.absolute{', '.object-cover{', '.grid{', '.backdrop-blur-xl{', '.focus\\:ring-blue-500\\/30:focus{', '.focus\\:ring-white\\/30:focus{']) assert.ok(stylesheet.includes(selector), `Missing built style: ${selector}`);
  for (const path of ['/', '/search', '/discover', '/schedule', '/decks', '/social', '/stats', '/profile', '/users/smoke-test-user']) {
    const response = await fetch(`http://${host}:${port}${path}`);
    const html = await response.text();

    assert.doesNotMatch(html,/assets\/Analytics-/);
    assert.equal(response.status, 200, `${path} should return HTTP 200`);
    assert.match(html, /<title>AniLog - Track & Discover Anime<\/title>/);
    assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="\/anilog-mark\.svg" \/>/);
    assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest" \/>/);
    assert.doesNotMatch(html, /vite\.svg|kitsu\.io\/images\/default_cover/);
    assert.doesNotMatch(html, /cdn\.tailwindcss\.com/, 'production must never compile styles in the browser');
    assert.match(html, /<link rel="stylesheet" crossorigin href="\/assets\/index-[^"]+\.css">/);
    assert.match(html, /<div id="root"><\/div>/);
    assert.match(html, /<script type="module" crossorigin src="\/assets\/index-[^"]+\.js"><\/script>/);
  }

  for (const asset of ['/anilog-mark.svg', '/anilog-social.svg', '/manifest.webmanifest', '/robots.txt', '/sitemap.xml']) {
    const response = await fetch(`http://${host}:${port}${asset}`);
    assert.equal(response.status, 200, `${asset} should return HTTP 200`);
    assert.ok((await response.text()).length > 20, `${asset} should not be empty`);
  }

  console.log('Production smoke test passed.');
} finally {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
