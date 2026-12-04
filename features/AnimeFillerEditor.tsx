import React, { useId } from 'react';
import { exactTime, timeFor, type LibraryEntry } from '../services/analytics';
import { countFillerEpisodes, formatFillerEpisodes, maxFillerInputLength, parseFillerEpisodes } from '../services/anime-filler';

export function AnimeFillerEditor({ entry, value, onChange, applyToRewatches, onRewatchesChange }: {
  entry: LibraryEntry;
  value: string;
  onChange: (value: string) => void;
  applyToRewatches: boolean;
  onRewatchesChange: (value: boolean) => void;
}) {
  const id = useId();
  const time = timeFor({ ...entry, skippedAnimeFiller: value });
  const guide = time.fillerGuide;
  const ranges = parseFillerEpisodes(value, time.total);
  const selected = ranges ? countFillerEpisodes(ranges, Infinity) : 0;
  const guideSelected = Boolean(guide && ranges && formatFillerEpisodes(ranges) === guide.episodes);

  return <section aria-labelledby={id} className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 id={id} className="text-sm font-semibold text-white">Filler episodes</h3>
      {!!selected && <span className="text-xs tabular-nums text-gray-300">{selected} marked to skip</span>}
    </div>
    {guide && <div className="space-y-1.5">
      <label className="flex min-h-9 cursor-pointer items-center gap-3 text-sm text-gray-100">
        <input type="checkbox" checked={guideSelected} onChange={event => onChange(event.target.checked ? guide.episodes : '')} className="size-4 shrink-0 accent-[var(--title-accent)]" />
        Skip all {guide.count} filler episodes from the guide
      </label>
      <p className="text-xs leading-relaxed text-gray-300">
        Mixed canon/filler episodes still count.{guide.reviewedThrough ? ` Guide checked through episode ${guide.reviewedThrough}.` : ''}{' '}
        <a href={guide.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white">Anime Filler List</a>
      </p>
    </div>}
    <details className="text-sm">
      <summary className="min-h-8 cursor-pointer py-1 text-gray-200 hover:text-white">{guide ? 'Choose specific episodes' : 'Enter skipped episodes'}</summary>
      <div className="mt-2 space-y-2">
        <label htmlFor={`${id}-episodes`} className="block text-xs font-semibold text-gray-200">Skipped episode numbers</label>
        <input id={`${id}-episodes`} value={value} onChange={event => onChange(event.target.value)} maxLength={maxFillerInputLength}
          placeholder="26, 97, 101–106" spellCheck={false} aria-invalid={!ranges} aria-describedby={`${id}-hint`} className="anilog-control w-full" />
        <p id={`${id}-hint`} className={`text-xs ${ranges ? 'text-gray-300' : 'text-red-300'}`}>
          {ranges ? 'Separate episodes or ranges with commas. Clear the field to count all episodes again.'
            : `Enter episode numbers${time.total ? ` from 1 to ${time.total}` : ''} or ascending ranges separated by commas.`}
        </p>
      </div>
    </details>
    {!!selected && <div className="space-y-1.5 border-t border-white/10 pt-3">
      <p aria-live="polite" className="text-xs text-gray-300">
        {time.skippedFillerEpisodes
          ? `${time.skippedFillerEpisodes} skipped in your logged progress${time.duration ? ` · ${exactTime(time.skippedFillerEpisodes * time.duration)} less estimated watch time` : ''}.`
          : 'Your watch time updates when your progress reaches a skipped episode.'}
      </p>
      <label className="flex min-h-8 cursor-pointer items-center gap-3 text-xs text-gray-200">
        <input type="checkbox" checked={applyToRewatches} onChange={event => onRewatchesChange(event.target.checked)} className="size-4 shrink-0 accent-[var(--title-accent)]" />
        I skipped these episodes on all rewatches too
      </label>
    </div>}
  </section>;
}
