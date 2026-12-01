import { createRemoteJWKSet, jwtVerify } from 'jose';
import { readTasteAnswer, readTasteRequest, tasteAnswerSchema, tasteInstructions, type TasteAiRequest } from '../../services/taste-ai-protocol';

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const model = '@cf/google/gemma-4-26b-a4b-it';

type Environment = {
  FIREBASE_PROJECT_ID: string;
  PREVIEW_ORIGIN: string;
  USER_LIMIT: { limit: (options: { key: string }) => Promise<{ success: boolean }> };
  AI: { run: (modelId: string, input: Record<string, unknown>) => Promise<unknown> };
};

export async function generateTasteAnswer(ai: Environment['AI'], input: TasteAiRequest) {
  const result = await ai.run(model, {
    messages: [
      { role: 'system', content: tasteInstructions + ' Schema: ' + JSON.stringify(tasteAnswerSchema) },
      { role: 'user', content: JSON.stringify(input) },
    ],
    response_format: { type: 'json_object' }, chat_template_kwargs: { enable_thinking: false },
    stream: false, store: false, max_tokens: 1500, temperature: 0.35,
  }) as { response?: unknown; choices?: Array<{ message?: { content?: string } }> };
  return readTasteAnswer(result?.response ?? result?.choices?.[0]?.message?.content, input.evidence);
}

async function authenticate(request: Request, project: string) {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (!token || token.length > 4096 || !project) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ['RS256'], issuer: `https://securetoken.google.com/${project}`, audience: project,
      requiredClaims: ['exp', 'iat', 'auth_time', 'sub'],
    });
    const now = Date.now() / 1000;
    const provider = (payload.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider;
    if (!provider || provider === 'anonymous' || !payload.sub || payload.sub.length > 128
      || typeof payload.iat !== 'number' || payload.iat > now
      || typeof payload.auth_time !== 'number' || payload.auth_time > now) return null;
    return payload.sub;
  } catch {
    return null;
  }
}

async function readBody(request: Request): Promise<unknown> {
  if (!request.body || !request.headers.get('Content-Type')?.startsWith('application/json')) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 24_000) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export default {
  async fetch(request: Request, env: Environment) {
    const origin = request.headers.get('Origin');
    if (!origin || origin !== env.PREVIEW_ORIGIN || new URL(request.url).pathname !== '/taste') {
      return new Response(null, { status: 404 });
    }
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    const reply = (body: object, status = 200) => Response.json(body, { headers, status });
    if (request.method === 'OPTIONS') return new Response(null, { headers, status: 204 });
    if (request.method !== 'POST') return reply({ error: 'Method unavailable.' }, 405);
    const user = await authenticate(request, env.FIREBASE_PROJECT_ID);
    if (!user) return reply({ error: 'Sign in to analyze your taste.' }, 401);
    const input = readTasteRequest(await readBody(request));
    if (!input) return reply({ error: 'This analysis request could not be read.' }, 400);

    try {
      if (!(await env.USER_LIMIT.limit({ key: user })).success) {
        return reply({ error: 'Give Taste a minute before asking again.' }, 429);
      }
      const answer = await generateTasteAnswer(env.AI, input);
      return answer ? reply(answer) : reply({ error: 'The model didn’t return an answer with usable evidence. Try again.' }, 502);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/quota|rate limit|allocation|capacity/i.test(message)) {
        return reply({ error: 'The free AI service has reached its limit. Try again later.' }, 429);
      }
      return reply({ error: 'Cloudflare AI is temporarily unavailable.' }, 503);
    }
  },
};
