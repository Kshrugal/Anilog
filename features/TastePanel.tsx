import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronRight, Compass } from 'lucide-react';
import { entryId, type LibraryEntry } from '../services/analytics';
import type { Catalogue } from '../services/franchises';
import { createMediaCache } from '../services/media-cache';
import { loadCharacterTitleLinks, type CharacterTitleLinks } from '../services/profile-artwork';
import type { ProfileIdentity } from '../services/profile-identity';
import { analyzeTaste, plannedTastePicks, tasteFranchises, tasteMedia, tasteRatingAverages, tasteStories, tasteThreshold, type TasteGenre, type TasteMetric } from '../services/taste';
import { TasteArt, TasteStories } from './TasteStories';
import { TasteAiReview } from './TasteAiReview';
import { buildTasteEvidence } from '../services/taste-ai-evidence';

const characterCache = createMediaCache<CharacterTitleLinks>({ ttlMs: 15 * 60_000, maxEntries: 20 });
const emptyCharacters: ProfileIdentity['showcases']['characters'] = [];
const metrics = [
  { id: 'score', label: 'Scores', cohort: 'rated', heading: 'Average rating' },
  { id: 'drop', label: 'Drops', cohort: 'finished or dropped', heading: 'Drop rate' },
  { id: 'favorite', label: 'Favorites', cohort: 'eligible', heading: 'Favorite rate' },
] as const;
const formatLabels = Object.fromEntries(tasteMedia.map(({ id, label }) => [id, label]));
const percent = (value: number) => `${Math.round(value * 100)}%`;
const metricValue = (value: number, metric: TasteMetric) => metric === 'score' ? value.toFixed(1) : percent(value);
const storyTypes = [
  { id: 'score', label: 'Tends to score higher', direction: 1 },
  { id: 'score', label: 'Tends to score lower', direction: -1 },
  { id: 'drop', label: 'Dropped more often', direction: 1 },
  { id: 'favorite', label: 'More often a favorite', direction: 1 },
] as const;

function difference(value: number, metric: TasteMetric) {
  const amount = metric === 'score' ? Math.round(Math.abs(value) * 10) / 10 : Math.round(Math.abs(value) * 100);
  if (!amount) return 'Even';
  return `${value > 0 ? '+' : '−'}${metric === 'score' ? amount.toFixed(1) : `${amount} pp`}`;
}

function GenreEvidence({ comparison, metric, onSelect }: {
  comparison: NonNullable<TasteGenre[TasteMetric]>;
  metric: TasteMetric;
  onSelect: (entry: LibraryEntry) => void;
}) {
  const [limit, setLimit] = useState(6);
  const byResult = [...comparison.titles].sort((a, b) => a.result - b.result || String(a.entry.title).localeCompare(String(b.entry.title)));
  const signed = comparison.delta >= 0 ? byResult.reverse() : byResult;
  const rows = metric === 'score' && signed.length > 6 ? [...signed.slice(0, 5), signed[signed.length - 1], ...signed.slice(5, -1)] : signed;
  const nextCount = Math.min(6, rows.length - limit);
  return <>
    <div className="stats-taste-evidence">
      {rows.slice(0, limit).map(({ entry, result }) => (
        <button type="button" key={entryId(entry)} onClick={() => onSelect(entry)} className="stats-taste-title">
          <TasteArt entry={entry} />
          <span>{entry.title}</span>
          <span>{metric === 'score' ? `${result}/10` : metric === 'drop' ? result ? 'Dropped' : 'Completed' : result ? 'Favorite' : 'In library'} <ArrowUpRight size={13} aria-hidden="true" /></span>
        </button>
      ))}
    </div>
    {nextCount > 0 && <button type="button" className="stats-taste-more" onClick={() => setLimit(limit + nextCount)}>Show {nextCount} more {nextCount === 1 ? 'title' : 'titles'} <ChevronRight size={15} aria-hidden="true" /></button>}
  </>;
}

export function TastePanel({ entries, format, catalogue, checkingCatalogue, showcases, analysisUserId, onFormat, onSelect }: {
  entries: LibraryEntry[];
  format: string;
  catalogue: Catalogue;
  checkingCatalogue: boolean;
  showcases?: ProfileIdentity['showcases'];
  analysisUserId?: string;
  onFormat: (format: string) => void;
  onSelect: (entry: LibraryEntry) => void;
}) {
  const [excluded, setExcluded] = useState('');
  const { memberships, options } = useMemo(() => tasteFranchises(entries, catalogue), [entries, catalogue]);
  const exclusion = excluded ? options.find(option => option.key === memberships[excluded]?.franchiseKey) : undefined;
  const scoped = useMemo(() => exclusion ? entries.filter(entry => memberships[entryId(entry)]?.franchiseKey !== exclusion.key) : entries,
    [entries, exclusion, memberships]);
  const model = useMemo(() => analyzeTaste(scoped, format, showcases), [scoped, format, showcases]);
  const originalAverages = useMemo(() => tasteRatingAverages(entries), [entries]);
  const characters = showcases?.characters ?? emptyCharacters;
  const characterKey = characters.map(item => item.id).sort().join('|');
  const hasEntries = entries.length > 0;
  const hasPlans = model.plans.length > 0;
  const [lookups, setLookups] = useState<{ key: string; matches: CharacterTitleLinks; incomplete: boolean } | null>(null);
  const [metric, setMetric] = useState<TasteMetric>('score');
  const [choice, setChoice] = useState<string | null>(null);
  const [genreLimit, setGenreLimit] = useState(8);
  const [pickLimit, setPickLimit] = useState(3);
  useEffect(() => {
    if (!characterKey || !hasEntries) return;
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
  }, [characterKey, hasEntries]);

  const currentLookups = lookups?.key === characterKey ? lookups : undefined;
  const links = currentLookups?.matches;
  const characterMatches = useMemo(() => links && Object.fromEntries(Object.entries(links).map(([id, appearances]) =>
    [id, appearances.map(appearance => appearance.titleId)])), [links]);
  const findings = useMemo(() => tasteStories(scoped, format, catalogue, memberships, characterMatches),
    [scoped, format, catalogue, memberships, characterMatches]);
  const evidence = useMemo(() => analysisUserId ? buildTasteEvidence(scoped, format, model, findings, characters, catalogue, links) : [],
    [analysisUserId, scoped, format, model, findings, characters, catalogue, links]);
  const picks = useMemo(() => plannedTastePicks(model, characterMatches), [model, characterMatches]);
  const favoriteCharacterNames = new Map(characters.map(character => [character.id, character.title]));
  const ranked = (kind: TasteMetric) => model.genres.filter(genre => genre[kind])
    .sort((a, b) => Math.abs(b[kind]?.delta ?? 0) - Math.abs(a[kind]?.delta ?? 0)
      || (b[kind]?.titles.length ?? 0) - (a[kind]?.titles.length ?? 0) || a.name.localeCompare(b.name));
  const genres = ranked(metric);
  const active = genres.find(genre => genre.key === choice) || genres[0];
  const comparison = active?.[metric];
  const metricLabel = metrics.find(item => item.id === metric) ?? metrics[0];
  const insights = storyTypes.flatMap(({ id, label, direction }) => {
    const genre = ranked(id).find(row => {
      const result = row[id];
      return result && result.delta * direction >= tasteThreshold[id] && (id === 'score' || result.total >= 2);
    });
    const result = genre?.[id];
    return genre && result ? [{ id, label, genre, result }] : [];
  });

  function chooseMetric(next: TasteMetric, genre: string | null = null) {
    setMetric(next);
    setChoice(genre);
    setGenreLimit(Math.max(8, genre ? ranked(next).findIndex(row => row.key === genre) + 1 : 0));
  }

  return <div className="space-y-4 anilog-panel-enter">
    {(options.length > 1 || exclusion) && <div className="stats-taste-scope">
      <label className="stats-taste-story-select">
        <span>Exclude a franchise</span>
        <select className="anilog-control" value={exclusion?.representative || ''} onChange={event => setExcluded(event.target.value)}>
          <option value="">All franchises included</option>
          {options.map(option => <option key={option.key} value={option.representative}>{option.name} · {option.count} {option.count === 1 ? 'title' : 'titles'}</option>)}
        </select>
      </label>
      <span role="status">{exclusion ? `Taste recalculated without ${exclusion.name}.` : ''}</span>
    </div>}
    {analysisUserId && <TasteAiReview key={`${format}:${exclusion?.key || ''}`} uid={analysisUserId} format={format} evidence={evidence} onSelect={onSelect} />}
    <section className="stats-panel">
      <div className="stats-panel-heading"><h2>Across media</h2><span>Average of saved ratings</span></div>
      <div className="stats-taste-media mt-3" role="group" aria-label="Filter taste by media">
        {model.media.map(item => {
          const original = originalAverages.get(item.id)?.toFixed(2);
          const mean = item.mean?.toFixed(2);
          return <button type="button" key={item.id} className="stats-taste-medium" aria-pressed={format === item.id} onClick={() => onFormat(format === item.id ? 'all' : item.id)}>
            <span className="font-semibold">{item.label}</span>
            <strong>{mean == null ? '—' : `${mean}/10`}</strong>
            <span className="stats-progress" aria-hidden="true"><span style={{ width: `${(item.mean ?? 0) * 10}%` }} /></span>
            <span className="text-xs text-gray-300">{item.rated} rated · {item.started} started · {item.dropped} dropped</span>
            {exclusion && original && original !== mean && <span className="text-xs text-gray-300">Was {original}/10 with {exclusion.name}</span>}
          </button>;
        })}
      </div>
    </section>
    <TasteStories findings={findings} favorites={characters} checkingCharacters={Boolean(characterKey && hasEntries && !characterMatches)}
      incompleteCharacters={Boolean(currentLookups?.incomplete)} checkingCatalogue={checkingCatalogue} onSelect={onSelect} />
    <details className="stats-panel stats-taste-genre-panel">
      <summary>Genre breakdown <span>{formatLabels[format] || 'All media'}</span></summary>
      {insights.length > 0 && <div className="stats-taste-stories">
        {insights.map(({ id, label, genre, result }) => <button type="button" key={label} className="stats-taste-story" aria-pressed={id === metric && active?.key === genre.key} onClick={() => chooseMetric(id, genre.key)}>
          <span>{label}</span>
          <strong>{genre.name}</strong>
          <span>{id === 'score' ? `${metricValue(result.actual, id)}/10 vs ${metricValue(result.baseline, id)}/10 for other genres`
            : `${metricValue(result.actual, id)} here vs ${metricValue(result.baseline, id)} elsewhere`}</span>
          <ArrowRight size={16} aria-hidden="true" />
        </button>)}
      </div>}
      <div className="stats-taste-explorer-heading">
        <h3>Explore genres</h3>
        <div className="anilog-segments stats-nav-small" role="group" aria-label="Taste comparisons">
          {metrics.map(({ id, label }) => <button type="button" key={id} aria-pressed={metric === id} onClick={() => chooseMetric(id)}>{label}</button>)}
        </div>
      </div>
      {active && comparison ? <div className="stats-taste-explorer">
        <div className="stats-taste-rankings" role="group" aria-label="Select a genre">
          {genres.slice(0, genreLimit).map(genre => {
            const result = genre[metric];
            if (!result) return null;
            const width = Math.min(50, Math.abs(result.delta) / (metric === 'score' ? 4 : 1) * 100);
            return <button type="button" key={genre.key} aria-pressed={active.key === genre.key} onClick={() => setChoice(genre.key)} className="stats-taste-genre">
              <span>{genre.name}</span><span className="stats-taste-delta" data-lower={result.delta < 0}>{difference(result.delta, metric)}</span>
              <span aria-hidden="true" className="stats-taste-axis"><span style={{ width: `${width}%`, left: `${result.delta >= 0 ? 50 : 50 - width}%` }} /></span>
            </button>;
          })}
          {genres.length > genreLimit && <button type="button" className="stats-taste-more" onClick={() => setGenreLimit(genreLimit + 8)}>Show more genres <ChevronRight size={15} aria-hidden="true" /></button>}
        </div>
        <div className="stats-taste-detail">
          <div aria-live="polite">
            <h4>{active.name}</h4>
            <dl className="stats-taste-comparison">
              <div><dt>{metricLabel.heading}{metric === 'score' ? ' (out of 10)' : ''}</dt><dd>{metricValue(comparison.actual, metric)}</dd></div>
              <div><dt>Outside this genre</dt><dd>{metricValue(comparison.baseline, metric)}</dd></div>
            </dl>
            <p>{comparison.titles.length} titles {metricLabel.cohort} here · {comparison.otherCount} title{comparison.otherCount === 1 ? '' : 's'} in the comparison</p>
          </div>
          <GenreEvidence key={`${format}:${metric}:${active.key}`} comparison={comparison} metric={metric} onSelect={onSelect} />
        </div>
      </div> : <p className="mt-3 text-sm text-gray-300">A comparison needs four titles in a genre and enough other titles in the same medium. {metric === 'drop' ? 'Only completed and dropped titles count.' : metric === 'favorite' ? 'Started, rated, and favorited titles count.' : 'Only titles with a saved rating count.'}</p>}
      <details className="stats-disclosure mt-3">
        <summary>How comparisons work</summary>
        <p className="px-3 pb-3 text-sm text-gray-300">Each genre is compared with other tagged titles in the same medium. All media weights those comparisons by the number of titles in each medium. Drops count only completed or dropped titles. Favorites use titles you started, rated, or pinned.</p>
      </details>
    </details>
    {(hasPlans || picks.length > 0) && <section className="stats-panel">
      <div className="stats-panel-heading"><h2 className="flex items-center gap-2"><Compass size={18} aria-hidden="true" /> What to start next</h2><span>From the planned list</span></div>
      {picks.length ? <div className="stats-taste-picks">
        {picks.slice(0, pickLimit).map(({ entry, medium, strongest, favorite, characters: matches, risk }) => {
          const names = matches.map(id => favoriteCharacterNames.get(id)).filter(Boolean);
          return <button className="stats-taste-pick" type="button" onClick={() => onSelect(entry)} key={entryId(entry)}>
            <TasteArt entry={entry} />
            <span>
              <span className="stats-taste-pick-medium">{formatLabels[medium]}</span>
              <strong>{entry.title}</strong>
              {strongest && <span>{strongest.name} averages {metricValue(strongest.score.actual, 'score')}/10 here, {strongest.score.delta.toFixed(1)} points above other {formatLabels[medium].toLowerCase()}.</span>}
              {favorite && <span>Shares {favorite.shared.join(', ')} with <b>{favorite.entry.title}</b>, a favorite.</span>}
              {names.length > 0 && <span>Features {names.join(', ')} from favorite characters.</span>}
              {risk && <span>{risk.name} has a higher drop rate · {percent(risk.drop.actual)} vs {percent(risk.drop.baseline)} elsewhere.</span>}
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </button>;
        })}
      </div> : <p className="mt-3 text-sm text-gray-300">No strong matches in the planned list for this selection yet.</p>}
      {picks.length > pickLimit && <button type="button" className="stats-taste-more mt-2" onClick={() => setPickLimit(pickLimit + 3)}>Show more picks <ChevronRight size={15} aria-hidden="true" /></button>}
    </section>}
  </div>;
}
