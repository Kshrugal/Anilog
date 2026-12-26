import { trackingDay } from './tracking';
// Browser-only observations. Never use them to calculate library totals.
export type SteamObservation = { id: string; day: string; minutes: number };
const keyFor = (uid: string) => 'anilog:steam-history:v1:' + uid;
export const historyEvent = 'anilog-steam-history';
export function readHistory(uid: string): SteamObservation[] | null {
  const raw = localStorage.getItem(keyFor(uid));
  if (!raw) return null;
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error('History unavailable');
  return rows.filter(r => typeof r?.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.day)
    && Number.isSafeInteger(r.minutes) && r.minutes > 0).slice(-2000);
}
export function setHistory(uid: string, enabled: boolean) {
  if (enabled) localStorage.setItem(keyFor(uid), '[]');
  else localStorage.removeItem(keyFor(uid));
}
export function recordHistory(uid: string, changes: { id: string; minutes: number }[]) {
  if (!changes.length) return;
  try {
    const rows = readHistory(uid);
    if (!rows) return;
    const day = trackingDay();
    const index = new Map(rows.map(row=>[row.day + ':' + row.id,row]));
    for (const {id, minutes} of changes) {
      if (!Number.isSafeInteger(minutes) || minutes <= 0) continue;
      const key = day + ':' + id;
      index.set(key, {id, day, minutes: (index.get(key)?.minutes || 0) + minutes});
    }
    localStorage.setItem(keyFor(uid), JSON.stringify([...index.values()].slice(-2000)));
    window.dispatchEvent(new Event(historyEvent));
  } catch { /* Storage limits must never interrupt a committed sync. */ }
}
