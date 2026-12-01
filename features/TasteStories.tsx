import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Bookmark, Film, Heart, RotateCcw } from 'lucide-react';
import { entryId, statusOf, type LibraryEntry } from '../services/analytics';
import type { ShowcaseItem } from '../services/profile-identity';
import { tasteMedia, type tasteStories } from '../services/taste';

const stories = [
  { id: 'characters', label: 'Favorite characters', Icon: Heart },
  { id: 'adaptations', label: 'Adaptations', Icon: Film },
  { id: 'revisits', label: 'Revisits', Icon: RotateCcw },
] as const;
type Story = typeof stories[number]['id'];
type Findings = ReturnType<typeof tasteStories>;
const mediaLabels = { anime: 'Anime', manga: 'Manga', vn: 'Visual novel' };
const scoreText = (value: number) => Number(value.toFixed(2)).toString();

export function TasteArt({ entry }: { entry: LibraryEntry }) {
  const image = entry.imageUrl || entry.attributes?.posterImage?.small;
  return <span className="stats-taste-art" aria-hidden="true">{image ? <img src={image} alt="" loading="lazy" /> : <Bookmark size={16} />}</span>;
}

function EvidenceTitle({ item, label, onSelect }: {
  item: { entry: LibraryEntry; medium: typeof tasteMedia[number]['id']; score: number };
  label?: string;
  onSelect: (entry: LibraryEntry) => void;
}) {
  const status = statusOf(item.entry);
  return <button type="button" className="stats-taste-evidence-card" onClick={() => onSelect(item.entry)}>
    <TasteArt entry={item.entry} />
    <span>
      <span className="stats-taste-pick-medium">{label ? `${label} · ` : ''}{mediaLabels[item.medium]}</span>
      <strong>{item.entry.title}</strong>
      <span>{item.score ? `${scoreText(item.score)}/10` : 'Unrated'}{status === 'dropped' ? ' · Dropped' : ''}</span>
    </span>
    <ArrowUpRight size={16} aria-hidden="true" />
  </button>;
}

function mediumMatch(adaptations: Findings['adaptations'], pair: Findings['adaptations'][number]) {
  const left = pair.source.medium;
  const right = pair.adaptation.medium;
  const groups = new Map<string, Set<number>>();
  for (const match of adaptations) {
    const sameOrder = match.source.medium === left && match.adaptation.medium === right;
    const reverseOrder = match.source.medium === right && match.adaptation.medium === left;
    if (!sameOrder && !reverseOrder) continue;
    const results = groups.get(match.source.group) || new Set<number>();
    results.add(Math.sign(sameOrder ? -match.difference : match.difference));
    groups.set(match.source.group, results);
  }
  if (groups.size < 2) return null;
  const outcomes = [...groups.values()];
  const leftWins = outcomes.filter(result => result.size === 1 && result.has(1)).length;
  const rightWins = outcomes.filter(result => result.size === 1 && result.has(-1)).length;
  return `Across ${groups.size} matched franchises, ${mediaLabels[left].toLowerCase()} led in ${leftWins}, ${mediaLabels[right].toLowerCase()} in ${rightWins}, and ${groups.size - leftWins - rightWins} tied or were mixed.`;
}

export function TasteStories({ findings, favorites, checkingCharacters, incompleteCharacters, checkingCatalogue, characterNotes, onSelect }: {
  findings: Findings;
  favorites: ShowcaseItem[];
  checkingCharacters: boolean;
  incompleteCharacters: boolean;
  checkingCatalogue: boolean;
  characterNotes?: ReactNode;
  onSelect: (entry: LibraryEntry) => void;
}) {
  const [view, setView] = useState<Story | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const activeView = view || (characterNotes ? 'characters' : stories.find(story => findings[story.id].length)?.id) || 'characters';
  const rows = findings[activeView];
  const activeKey = (rows.find(row => row.key === choice) || rows[0])?.key;
  const selectedCharacter = findings.characters.find(row => row.key === activeKey);
  const selectedAdaptation = findings.adaptations.find(row => row.key === activeKey);
  const selectedRevisit = findings.revisits.find(row => row.key === activeKey);
  const scoreGap = Math.abs(selectedAdaptation?.difference ?? 0);

  return <section className="stats-panel stats-taste-lead">
    <div className="stats-panel-heading"><h2>Stories in the library</h2></div>
    <div className="anilog-segments stats-nav-small stats-taste-story-tabs" role="group" aria-label="Taste stories">
      {stories.map(({ id, label, Icon }) => <button key={id} type="button" aria-pressed={activeView === id} onClick={() => { setView(id); setChoice(null); }}>
        <Icon size={15} aria-hidden="true" />{label}{findings[id].length > 0 && <span>{findings[id].length}</span>}
      </button>)}
    </div>
    {rows.length > 1 && <label className="stats-taste-story-select">
      <span>{activeView === 'adaptations' ? 'Compare a pair' : 'Explore a title'}</span>
      <select className="anilog-control" value={activeKey} onChange={event => setChoice(event.target.value)}>
        {rows.map(row => <option key={row.key} value={row.key}>
          {'source' in row ? `${row.source.entry.title} (${mediaLabels[row.source.medium]}) / ${row.adaptation.entry.title} (${mediaLabels[row.adaptation.medium]})` : row.entry.title}
        </option>)}
      </select>
    </label>}
    {activeView === 'characters' && (selectedCharacter ? <div className="stats-taste-story-body">
      <div className="stats-taste-story-copy" aria-live="polite">
        <div className="stats-taste-cast">
          {favorites.filter(character => selectedCharacter.matches.includes(character.id)).map(character => <span key={character.id}>
            <img src={character.imageUrl} alt="" loading="lazy" />{character.title}
          </span>)}
        </div>
        <h3>{selectedCharacter.dropped ? 'A favorite from a dropped title'
          : selectedCharacter.gap >= 1 ? 'A favorite in a lower-rated title' : 'A favorite character in the library'}</h3>
        <p>{selectedCharacter.typical && selectedCharacter.score
          ? `${scoreText(selectedCharacter.score)}/10 here vs a typical ${scoreText(selectedCharacter.typical.score)}/10 across ${selectedCharacter.typical.franchises} other ${mediaLabels[selectedCharacter.medium].toLowerCase()} franchises.`
          : 'The catalogue links these character favorites to this title.'}</p>
      </div>
      <EvidenceTitle item={selectedCharacter} onSelect={onSelect} />
    </div> : <p className="stats-taste-story-empty" role="status">
      {checkingCharacters ? 'Checking favorite-character appearances…'
        : incompleteCharacters ? 'Some catalogue appearances are temporarily unavailable.'
        : favorites.length ? 'There are no verified appearances in the titles in this view yet.'
        : 'Character favorites from the profile appear here.'}
    </p>)}
    {activeView === 'characters' && characterNotes}
    {activeView === 'adaptations' && (selectedAdaptation ? <div className="stats-taste-story-body stats-taste-story-pair">
      <div className="stats-taste-story-copy" aria-live="polite">
        <h3>{selectedAdaptation.difference === 0 ? 'The two versions tied'
          : `${mediaLabels[(selectedAdaptation.difference > 0 ? selectedAdaptation.adaptation : selectedAdaptation.source).medium]} scored ${scoreText(scoreGap)} ${scoreGap === 1 ? 'point' : 'points'} higher`}</h3>
        <p>{mediumMatch(findings.adaptations, selectedAdaptation) || 'Saved ratings for the source and its adaptation.'}</p>
      </div>
      <EvidenceTitle item={selectedAdaptation.source} label="Source" onSelect={onSelect} />
      <EvidenceTitle item={selectedAdaptation.adaptation} label="Adaptation" onSelect={onSelect} />
      {selectedAdaptation.reference && <a className="stats-taste-more" href={selectedAdaptation.reference} target="_blank" rel="noreferrer">Official adaptation credit <ArrowUpRight size={13} aria-hidden="true" /></a>}
    </div> : <p className="stats-taste-story-empty" role="status">
      {checkingCatalogue ? 'Checking catalogue relationships…' : 'Rate a source and its adaptation in different media to compare them here.'}
    </p>)}
    {activeView === 'revisits' && (selectedRevisit ? <div className="stats-taste-story-body">
      <div className="stats-taste-story-copy" aria-live="polite">
        <h3>{selectedRevisit.belowTypical ? 'Revisited despite a lower score' : 'A title revisited'}</h3>
        <p>{selectedRevisit.repeats} logged {selectedRevisit.medium === 'anime'
          ? selectedRevisit.repeats === 1 ? 'rewatch' : 'rewatches'
          : selectedRevisit.repeats === 1 ? 'reread' : 'rereads'}{selectedRevisit.typical && selectedRevisit.score
            ? ` · ${scoreText(selectedRevisit.score)}/10 here vs a typical ${scoreText(selectedRevisit.typical.score)}/10 across ${selectedRevisit.typical.franchises} other ${mediaLabels[selectedRevisit.medium].toLowerCase()} franchises`
            : ''}.</p>
      </div>
      <EvidenceTitle key={entryId(selectedRevisit.entry)} item={selectedRevisit} onSelect={onSelect} />
    </div> : <p className="stats-taste-story-empty">Logged rewatches and rereads appear here.</p>)}
  </section>;
}
