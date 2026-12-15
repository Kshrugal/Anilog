import { writeFile } from 'node:fs/promises';
import { loadEnv } from 'vite';

// Copy only the public Firebase identifiers from the existing frontend build.
const env = loadEnv('production', process.cwd(), 'VITE_');
await writeFile(new URL('firebase-config.json', import.meta.url), JSON.stringify({
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
  preview: env.VITE_DEPLOY_ENV === 'preview',
}));
