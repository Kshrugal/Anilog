import { getAuth } from 'firebase/auth';
import { readTasteAnswer, tasteAnswerSchema, tasteInstructions, type TasteAiRequest } from './taste-ai-protocol';

type LocalModel = {
  availability(): Promise<string>;
  create(options: { initialPrompts: Array<{ role: 'system'; content: string }>; signal: AbortSignal }): Promise<LocalSession>;
};
type LocalSession = {
  prompt(input: string, options: { responseConstraint: typeof tasteAnswerSchema; signal: AbortSignal }): Promise<string>;
  destroy(): void;
};

const previewWorker = 'https://anilog-taste-preview.anilog.workers.dev/taste';
const cloudTasteUrl = (import.meta.env.VITE_TASTE_AI_URL || (import.meta.env.VITE_DEPLOY_ENV === 'preview' ? previewWorker : '')).trim();

export async function tasteAiService(uid: string) {
  const user = cloudTasteUrl ? getAuth().currentUser : null;
  if (cloudTasteUrl && user?.uid === uid && !user.isAnonymous) {
    const health = await fetch(cloudTasteUrl, { signal: AbortSignal.timeout(3500), cache: 'no-store', redirect: 'error' }).catch(() => null);
    if (health?.status === 405) return 'cloud' as const;
  }
  const model = (window as Window & { LanguageModel?: LocalModel }).LanguageModel;
  const availability = typeof model?.availability === 'function' ? await model.availability() : '';
  return ['available', 'downloadable', 'downloading'].includes(availability) ? 'device' as const : null;
}

export async function openDeviceModel(signal: AbortSignal) {
  const model = (window as Window & { LanguageModel?: LocalModel }).LanguageModel;
  if (!model) throw new Error('On-device AI is unavailable in this browser.');
  return model.create({ initialPrompts: [{ role: 'system', content: tasteInstructions }], signal });
}

export async function runTasteAnalysis(input: TasteAiRequest, uid: string, signal: AbortSignal, local?: LocalSession) {
  if (local) {
    const raw = await local.prompt(JSON.stringify(input), { responseConstraint: tasteAnswerSchema, signal });
    const answer = readTasteAnswer(raw, input.evidence);
    if (!answer) throw new Error('The model didn’t return an answer with usable evidence. Try again.');
    return answer;
  }
  const user = getAuth().currentUser;
  if (!cloudTasteUrl || user?.uid !== uid || user.isAnonymous) throw new Error('Sign in to analyze your taste.');
  const token = await user.getIdToken();
  const response = await fetch(cloudTasteUrl, {
    method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(40_000)]), cache: 'no-store', redirect: 'error', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Taste analysis is temporarily unavailable.');
  const answer = readTasteAnswer(data, input.evidence);
  if (!answer) throw new Error('The model didn’t return an answer with usable evidence. Try again.');
  return answer;
}
