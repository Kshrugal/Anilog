import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import ts from 'typescript';

const require = createRequire(import.meta.url);
async function moduleUrl(file, replacements = {}) {
  const source = await readFile(new URL(file, import.meta.url), 'utf8');
  let script = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext });
  for (const [specifier, url] of Object.entries(replacements)) script = script.replace(`'${specifier}'`, `'${url}'`);
  return `data:text/javascript;base64,${Buffer.from(script).toString('base64')}`;
}
const protocolUrl = await moduleUrl('../services/taste-ai-protocol.ts');
const { readTasteRequest, readTasteAnswer } = await import(protocolUrl);
const rows = [
  { id: 'E1', title: 'A title', score: 8.5, medium: 'anime', notes: 'PRIVATE', characterReasons: ['PRIVATE'] },
  { id: 'E2', title: 'Another title', status: 'dropped', medium: 'manga' },
];

test('Taste strips private and unknown fields and rejects citations outside supplied evidence', () => {
  const request = readTasteRequest({ scope: 'all', notes: 'PRIVATE', evidence: rows, previous: 'PRIVATE', question: '' });
  assert.doesNotMatch(JSON.stringify(request), /PRIVATE/);
  assert.equal(request.evidence[0].score, 8.5);
  assert.equal(readTasteRequest({ evidence: [rows[0], rows[0]] }), null);
  const answer = readTasteAnswer({ headline: 'A contrast', findings: [
    { title: 'Strong example', text: 'A grounded answer.', evidence: ['E1', 'E1', 'E99'] },
    { title: 'Unsupported', text: 'A claim without evidence.', evidence: ['E99'] },
  ] }, request.evidence);
  assert.deepEqual(answer.findings.map(finding => finding.evidence), [['E1']]);
  assert.equal(readTasteAnswer('{ malformed', request.evidence), null);
});

test('Taste Worker verifies the Firebase token and limits inference to sanitized Preview requests', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'test-key', alg: 'RS256', use: 'sig' };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async request => {
    assert.match(request.url || String(request), /^https:\/\/www.googleapis.com\/service_accounts\/v1\/jwk\/securetoken/);
    return Response.json({ keys: [jwk] });
  };
  try {
    const { default: worker } = await import(await moduleUrl('../workers/taste/index.ts', {
      jose: pathToFileURL(require.resolve('jose')).href, '../../services/taste-ai-protocol': protocolUrl,
    }));
    const now = Math.floor(Date.now() / 1000);
    const token = (project = 'demo-test', provider = 'password') => new SignJWT({ auth_time: now - 5, firebase: { sign_in_provider: provider } })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' }).setSubject('signed-user')
      .setIssuer(`https://securetoken.google.com/${project}`).setAudience(project).setIssuedAt(now - 5).setExpirationTime(now + 120).sign(privateKey);
    let calls = 0;
    let allowed = true;
    const origin = 'https://preview.example';
    const env = {
      FIREBASE_PROJECT_ID: 'demo-test', PREVIEW_ORIGIN: origin,
      USER_LIMIT: { limit: async ({ key }) => { assert.equal(key, 'signed-user'); return { success: allowed }; } },
      AI: { run: async (_, modelInput) => {
        calls++;
        assert.doesNotMatch(JSON.stringify(modelInput), /PRIVATE/);
        assert.equal(modelInput.store, false);
        return { choices: [{ message: { content: JSON.stringify({
          headline: 'An interesting contrast', findings: [{ title: 'A pattern', text: 'Two different outcomes.', evidence: ['E1', 'E2'] }],
        }) } }] };
      } },
    };
    const send = (bearer, site = origin, contents = { evidence: rows }) => worker.fetch(new Request('https://taste.example/taste', {
      method: 'POST', headers: { Origin: site, Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body: JSON.stringify(contents),
    }), env);
    assert.equal((await send(await token(), 'https://other.example')).status, 404);
    assert.equal((await send('bad-token')).status, 401);
    assert.equal((await send(await token('other-project'))).status, 401);
    assert.equal((await send(await token('demo-test', 'anonymous'))).status, 401);
    assert.equal((await send(await token(), origin, { evidence: rows, pad: 'x'.repeat(25_000) })).status, 400);
    allowed = false;
    assert.equal((await send(await token())).status, 429);
    assert.equal(calls, 0);
    allowed = true;
    const response = await send(await token());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await response.json()).findings[0].evidence, ['E1', 'E2']);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
