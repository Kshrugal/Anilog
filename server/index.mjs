import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import handler from 'serve-handler';
import { createSteamHandler } from './steam.mjs';

function deployedSteamHandler() {
  let build = {};
  try { build = JSON.parse(readFileSync(new URL('firebase-config.json', import.meta.url), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const preview = build.preview || process.env.K_SERVICE === 'anilog-preview';
  const deployedOrigin = preview ? 'https://anilog-preview-onqobmz65a-uc.a.run.app' : 'https://anilog.app';
  return createSteamHandler({
    origin: process.env.ANILOG_STEAM_ORIGIN || deployedOrigin,
    projectId: process.env.ANILOG_FIREBASE_PROJECT_ID || build.projectId,
    appId: process.env.ANILOG_FIREBASE_APP_ID || build.appId,
    connectionDoc: process.env.ANILOG_STEAM_CONNECTION_DOC || (preview ? 'steam-connection-preview' : 'steam-connection'),
    apiKey: process.env.STEAM_WEB_API_KEY,
  });
}

export function createAniLogServer({ steam = deployedSteamHandler() } = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/steam/')) return await steam(req, res, url);
      if (url.pathname.startsWith('/api/')) { res.writeHead(404); return res.end(); }
      await handler(req, res, {
        public: 'dist', cleanUrls: false, directoryListing: false,
        rewrites: [{ source: '**', destination: '/index.html' }],
        headers: [{ source: 'assets/**', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }],
      });
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  createAniLogServer().listen(Number(process.env.PORT || 3000), '0.0.0.0');
}
