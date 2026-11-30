import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Heart, Sparkles, Star } from 'lucide-react';
import type { LibraryEntry } from '../services/analytics';
import { createMediaCache } from '../services/media-cache';
import { loadCharacterTitleLinks } from '../services/profile-artwork';
import { showcaseUrl, type ProfileIdentity } from '../services/profile-identity';
import { analyzeTaste, tasteKeys, tasteScore } from '../services/taste';

const characterCache = createMediaCache<Record<string, string[]>>({ ttlMs: 15 * 60_000, maxEntries: 20 });
const emptyCharacters: ProfileIdentity['showcases']['characters'] = [];
const formatLabels = { all: 'All media', anime: 'Anime', manga: 'Manga', vn: 'Visual novels' };

export function TastePanel({ entries, format, showcases, onFormat, onSelect }: {
  entries: LibraryEntry[];
  format: string;
  showcases?: ProfileIdentity['showcases'];
  onFormat: (format: string) => void;
  onSelect: (entry: LibraryEntry) => void;
}) {
  const model = useMemo(() => analyzeTaste(entries, format, showcases), [entries, format, showcases]);
  const characters = showcases?.characters ?? emptyCharacters;
  const characterKey = characters.map(item => item.id).sort().join('|');
  const [lookups, setLookups] = useState<{ key: string; matches: Record<string, string[]>; incomplete: boolean } | null>(null);
  useEffect(() => {
    if (!characterKey) return;
    let active = true;
    const ids = characterKey.split('|');
    const requests = (['anilist', 'vndb'] as const).flatMap(source => {
      const selected = ids.filter(id => id.startsWith(`${source}:`));
      return selected.length ? [characterCache.get(selected.join('|'), () => loadCharacterTitleLinks(selected, source))] : [];
    });
    void Promise.allSettled(requests).then(results => {
      if (!active) return;
      const matches = Object.assign({}, ...results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []));
      setLookups({ key: characterKey, matches, incomplete: results.some(result => result.status === 'rejected') });
    });
    return () => { active = false; };
  }, [characterKey]);
  const current = lookups?.key === characterKey ? lookups : null;
  const characterTitleKeys = new Set(Object.values(current?.matches ?? {}).flat());
  const characterStandouts = model.standouts.filter(entry => tasteKeys(entry).some(key => characterTitleKeys.has(key))).length;
  const topMediums = model.media.filter(item => item.rated >= 3).sort((a, b) => (b.mean ?? 0) - (a.mean ?? 0));
  const lead = topMediums.length > 1 && (topMediums[0].mean ?? 0) - (topMediums[1].mean ?? 0) >= .3 ? topMediums[0] : null;
  const topGenre = model.affinities[0];
  const genrePanels = [
    { rows: model.affinities, title: 'Genres in standouts', kind: 'liked', caption: 'Standouts are favorites and titles rated 8 or higher.' },
    { rows: model.dropPatterns, title: 'Genres in drops', kind: 'dropped', caption: 'Genres appear here after at least two dropped titles.' },
  ] as const;
  const scopes = [
    { label: 'Favorites', description: 'Library favorites and matching profile picks', items: model.picks },
    { label: 'Rated 8 or higher', description: 'The strongest scores in this selection', items: model.high },
    { label: 'Rated 5 or lower', description: 'The lowest scores in this selection', items: model.low },
    { label: 'Dropped', description: 'Titles marked Dropped, with or without a score', items: model.drops },
  ];
  const evidence = (items: LibraryEntry[]) => items.slice(0, 6).map(entry => (
    <button type="button" key={String(entry.id || entry.kitsuId)} onClick={() => onSelect(entry)} className="stats-taste-title">
      <span>{entry.title}</span><span>{tasteScore(entry) ? `${tasteScore(entry)}/10` : 'Unrated'} <ArrowUpRight size={13} aria-hidden="true" /></span>
    </button>
  ));

  return <div className="space-y-4 anilog-panel-enter">
    <section className="stats-panel stats-taste-lead" aria-labelledby="stats-taste-heading">
      <div className="stats-panel-heading"><h2 id="stats-taste-heading" className="flex items-center gap-2"><Sparkles size={18} aria-hidden="true" /> Taste profile</h2><span>{formatLabels[format]} · {model.rated.length.toLocaleString()} rated</span></div>
      {topGenre ? <p className="mt-3 text-lg font-semibold text-white"><span className="stats-link">{topGenre.name}</span> appears in {topGenre.liked.length} of {model.standouts.length} standout titles.</p>
        : <p className="mt-3 text-sm text-gray-300">Repeated genres emerge as more titles are rated or marked as favorites.</p>}
      <p className="mt-2 text-sm text-gray-300">{model.standouts.length} standout titles · {model.high.length} rated 8+ · {model.low.length} rated 5 or below · {model.drops.length} dropped</p>
    </section>
    <section className="stats-panel">
      <div className="stats-panel-heading"><h2>Across media</h2><span>Average of saved ratings</span></div>
      <div className="stats-taste-media mt-3" role="group" aria-label="Filter taste by media">
        {model.media.map(item => <button type="button" key={item.id} className="stats-taste-medium" aria-pressed={format === item.id} onClick={() => onFormat(format === item.id ? 'all' : item.id)}>
          <span className="font-semibold">{item.label}</span>
          <strong>{item.mean == null ? '—' : `${item.mean.toFixed(2)}/10`}</strong>
          <span className="stats-progress" aria-hidden="true"><span style={{ width: `${(item.mean ?? 0) * 10}%` }} /></span>
          <span className="text-xs text-gray-300">{item.rated} rated · {item.started} started · {item.dropped} dropped</span>
        </button>)}
      </div>
      {lead && <p className="mt-3 text-sm text-gray-300">{lead.label} has the highest average among media with at least three ratings, at {lead.mean?.toFixed(2)} from {lead.rated} titles.</p>}
    </section>
    <div className="stats-taste-media !grid-cols-1 md:!grid-cols-2">
      {genrePanels.map(({ rows, title, kind, caption }) => (
        <section className="stats-panel" key={title}>
          <div className="stats-panel-heading"><h2>{title}</h2></div>
          <p className="mb-3 mt-1 text-xs text-gray-400">{caption}</p>
          {rows.length ? rows.map(row => (
            <details key={row.name} className="stats-disclosure mb-2">
              <summary><span>{row.name}</span><span className="ml-auto text-xs text-gray-400">{row[kind].length} titles</span></summary>
              <div className="px-3 pb-2">{evidence(row[kind])}</div>
            </details>
          )) : <p className="text-sm text-gray-400">No repeated genres in this selection yet.</p>}
        </section>
      ))}
    </div>
    <section className="stats-panel">
      <div className="stats-panel-heading"><h2 className="flex items-center gap-2"><Heart size={16} aria-hidden="true" /> Character connections</h2></div>
      {characters.length ? <>
        <p className="my-2 text-sm text-gray-300">Favorite characters and their catalogue appearances in this library.</p>
        {characterStandouts > 0 && <p className="mb-2 text-sm text-gray-200">Favorite characters appear in {characterStandouts} of {model.standouts.length} standout titles in this selection.</p>}
        {!current && <p className="text-xs text-gray-400" role="status">Looking up appearances…</p>}
        {current?.incomplete && <p className="text-xs text-gray-400">Some catalogue appearances are unavailable.</p>}
        <div className="stats-taste-media mt-3">
          {characters.map(character => {
            const keys = new Set(current?.matches[character.id]);
            const linked = model.selected.filter(entry => tasteKeys(entry).some(key => keys.has(key)))
              .sort((a, b) => tasteScore(b) - tasteScore(a));
            return <div className="stats-taste-character" key={character.id}>
              <a href={showcaseUrl(character)} target="_blank" rel="noopener noreferrer" className="stats-taste-character-link"><img src={character.imageUrl} alt="" width="32" height="40" loading="lazy" /><span>{character.title}</span><ArrowUpRight size={13} aria-hidden="true" /></a>
              {linked.length ? evidence(linked.slice(0, 3)) : current && !current.incomplete && <p className="text-xs text-gray-400">No matches in this selection.</p>}
            </div>;
          })}
        </div>
      </> : <p className="mt-2 text-sm text-gray-400">Favorite characters from the profile appear here when they’re available.</p>}
    </section>
    <section className="stats-panel">
      <div className="stats-panel-heading mb-3"><h2 className="flex items-center gap-2"><Star size={16} aria-hidden="true" /> Titles behind the profile</h2></div>
      {scopes.map(scope => <details className="stats-disclosure mb-2" key={scope.label}>
        <summary>{scope.label}<span className="ml-auto text-xs text-gray-400">{scope.items.length} titles</span></summary>
        <div className="px-3 pb-2"><p className="mb-1 text-xs text-gray-400">{scope.description}.</p>
          {scope.items.length ? evidence(scope.items) : <p className="py-2 text-sm text-gray-400">No matching titles.</p>}
        </div>
      </details>)}
    </section>
  </div>;
}
