import { useMemo, useState } from 'react';
import type { useGameLogs } from './useGameLogs';
import { AnimeCard } from '../App';
import { gameTitle, type GameTitle } from '../services/game-catalogue';
import { gameStatuses } from '../services/game-library';
import { rankTitles } from '../services/title-search';

export const gameGrid = 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6';

export function GameLibrary({ gameState, term, onSelect }: {
  gameState: ReturnType<typeof useGameLogs>; term: string; onSelect: (game: GameTitle) => void;
}) {
  const error = gameState.unavailable;
  const entries = useMemo(() => gameState.loading ? null : [...gameState.entries]
    .sort((a,b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title)), [gameState.entries, gameState.loading]);
  const [status, setStatus] = useState('all');
  const [limit, setLimit] = useState(24);

  const candidates = (entries || []).filter(item => status === 'all' || status === item.status);
  const matches = term ? rankTitles(term, candidates).filter(match => match.score >= 73).map(match => match.title) : candidates;
  return <section className="space-y-4" aria-label="My games">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <h2 className="text-xl font-bold text-white">My games</h2>
        <p className="text-sm text-gray-300">Games follow library visibility. Hide a game from Stats and profile in its log.</p>
      </div>
      <select aria-label="Filter my games by status" className="anilog-control" value={status} onChange={event => { setStatus(event.target.value); setLimit(24); }}>
        <option value="all">All statuses</option>
        {Object.entries(gameStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    {error ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-200">
      Could not load your games. <button type="button" className="anilog-control" onClick={gameState.retry}>Retry</button>
    </div> : !entries ? <p role="status" className="text-sm text-gray-400">Loading your games…</p>
      : !entries.length ? <p className="anilog-surface rounded-xl p-4 text-sm text-gray-300">Add a game from the catalogue or log one manually to get started.</p>
      : !matches.length && <p className="text-sm text-gray-300">No saved games match these filters.</p>}
    {!error && matches.length > 0 && <div className={gameGrid}>
      {matches.slice(0, limit).map(entry => {
        const game = gameTitle(entry.id, entry.title);
        const time = entry.playtimeMinutes > 0 ? ` · ${(entry.playtimeMinutes / 60).toLocaleString(undefined, { maximumFractionDigits: 2 })}h` : '';
        return <AnimeCard key={entry.id} anime={{ ...game, score: entry.score }} onCardClick={() => onSelect(game)}
          catalogueMeta={{ mediaLabel: 'Game', subtitle: `${gameStatuses[entry.status]}${time}` }} />;
      })}
    </div>}
    {!error && matches.length > limit && <button type="button" className="anilog-control" onClick={() => setLimit(value => value + 24)}>Show more games</button>}
  </section>;
}
