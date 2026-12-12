import { useState } from 'react';
import { Trophy } from 'lucide-react';
import type { Firestore } from 'firebase/firestore';
import { loadSteamAchievements } from '../services/steam-sync';

export function SteamAchievements({ db, appId, uid, gameId, steamId }: {
  db: Firestore; appId: string; uid: string; gameId: number; steamId: string;
}) {
  const [summary, setSummary] = useState<{ unlocked: number; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    setLoading(true);
    setError('');
    try { setSummary(await loadSteamAchievements(db, appId, uid, gameId, steamId)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load Steam achievements.'); }
    finally { setLoading(false); }
  }
  return <section className="anilog-surface space-y-2 rounded-xl p-3" aria-label="Steam achievements">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Trophy size={16} aria-hidden="true" /> Steam achievements</h3>
      {!summary && <button type="button" className="anilog-control" disabled={loading} onClick={() => void load()}>
        {loading ? 'Loading…' : error ? 'Retry' : 'Load achievements'}
      </button>}
    </div>
    {summary && <div role="status" className="space-y-1.5 text-sm text-gray-300">
      <p>{summary.total ? `${summary.unlocked.toLocaleString()} of ${summary.total.toLocaleString()} unlocked` : 'No achievements reported for this game.'}</p>
      {summary.total > 0 && <progress value={summary.unlocked} max={summary.total} aria-label="Steam achievement progress"
        className="block h-2 w-full overflow-hidden rounded-full bg-white/10 [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:bg-sky-300 [&::-moz-progress-bar]:bg-sky-300" />}
    </div>}
    {error && <p role="alert" className="text-xs text-rose-200">{error}</p>}
  </section>;
}
