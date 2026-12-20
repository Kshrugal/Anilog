import { useState } from 'react';
import { BookOpen, Gamepad2, LibraryBig, Tv } from 'lucide-react';

export function MediumIcon({ kind }: { kind: string }) {
  const Icon = kind === 'game' ? Gamepad2 : kind === 'manga' ? LibraryBig : kind === 'vn' ? BookOpen : Tv;
  return <Icon size={15} aria-hidden="true" />;
}

export function LogSkeleton({ label }: { label: string }) {
  return <div className="log-skeleton" role="status">
    <span className="sr-only">{label}</span><i /><i /><i />
  </div>;
}

export function ScoreControl({ score, onChange }: { score: number; onChange: (value: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? score;
  const change = (value: number) => {
    setHover(null);
    onChange(Math.max(0, Math.min(10, Math.round(value * 2) / 2)));
  };
  return <div className="score-control" role="group" aria-label="Personal rating">
    <div className="flex items-center justify-between text-xs font-semibold">
      <span>Rating</span>
      <output className="tabular-nums">{shown ? shown + ' / 10' : 'Unrated'}</output>
    </div>
    <div className="score-scale" onMouseLeave={() => setHover(null)}>
      {Array.from({ length: 10 }, (_, i) => i + 1).map(value =>
        <button key={value} type="button" aria-label={`Rate ${value} out of 10`} aria-pressed={value === score}
          tabIndex={value === Math.max(1, Math.ceil(score)) ? 0 : -1}
          data-fill={value <= shown ? 'full' : value - shown === 0.5 ? 'half' : 'empty'}
          onClick={() => change(value)} onMouseEnter={() => setHover(value)}
          onKeyDown={event => {
            const next = ({ ArrowRight: score + .5, ArrowUp: score + .5, ArrowLeft: score - .5,
              ArrowDown: score - .5, Home: 0, End: 10 } as Record<string, number>)[event.key];
            if (next === undefined) return;
            event.preventDefault();
            change(next);
            const index = Math.max(0, Math.min(9, Math.ceil(next) - 1));
            (event.currentTarget.parentElement?.children[index] as HTMLElement)?.focus();
          }}>{value}</button>)}
    </div>
    <div className="flex items-center gap-1.5 text-xs">
      <button type="button" className="anilog-control" aria-label="Decrease score by half a point" disabled={score <= 0} onClick={() => change(score - .5)}>−½</button>
      <button type="button" className="anilog-control" aria-label="Increase score by half a point" disabled={score >= 10} onClick={() => change(score + .5)}>+½</button>
      {score > 0 && <button type="button" className="ml-auto min-h-11 px-2 text-gray-300 hover:text-white" onClick={() => change(0)}>Clear rating</button>}
    </div>
  </div>;
}
