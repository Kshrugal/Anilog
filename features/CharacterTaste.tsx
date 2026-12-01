import { useState } from 'react';
import { ArrowUpRight, Edit3 } from 'lucide-react';
import type { LibraryEntry } from '../services/analytics';
import { characterReasons, type CharacterReason } from '../services/character-reasons';
import type { ShowcaseItem } from '../services/profile-identity';
import type { tasteStories } from '../services/taste';
import { CharacterReasonPicker } from './CharacterReasons';
import { useCharacterReasons, type ReasonAccount } from './useCharacterReasons';

type Appearance = ReturnType<typeof tasteStories>['characters'][number];
const mediumLabels = { anime: 'Anime', manga: 'Manga', vn: 'Visual novel' };

export function CharacterTaste({ account, favorites, appearances, onSelect }: {
  account: ReasonAccount;
  favorites: ShowcaseItem[];
  appearances: Appearance[];
  onSelect: (entry: LibraryEntry) => void;
}) {
  const notes = useCharacterReasons(account);
  const [filter, setFilter] = useState<CharacterReason | null>(null);
  const [editing, setEditing] = useState<{ id: string; reasons: CharacterReason[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const annotated = favorites.filter(item => notes.values[item.id]?.length);
  const patterns = characterReasons.map(([id, label]) => ({
    id, label, favorites: annotated.filter(item => notes.values[item.id].includes(id)),
  })).filter(item => item.favorites.length).sort((a, b) => b.favorites.length - a.favorites.length);
  const active = patterns.find(item => item.id === filter) ?? patterns[0];
  const evidence = active?.favorites.map(character => ({
    character,
    titles: appearances.filter(title => title.matches.includes(character.id)),
  })) ?? [];
  const differentMedia = evidence.some((row, index) => row.titles.some(title =>
    evidence.slice(index + 1).some(other => other.titles.some(appearance => appearance.medium !== title.medium))));
  const differentFranchises = evidence.some((row, index) => row.titles.some(title =>
    evidence.slice(index + 1).some(other => other.titles.some(appearance => appearance.group !== title.group))));
  const contrasts = new Set(evidence.flatMap(row => row.titles.filter(title => title.dropped || title.gap >= 1).map(title => title.key)));
  const editedCharacter = favorites.find(item => item.id === editing?.id);

  async function save() {
    if (!editing || !editedCharacter || saving) return;
    setSaving(true);
    setError('');
    try {
      await notes.save(editing.id, editing.reasons);
      setEditing(null);
    } catch {
      setError('Your reasons could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="stats-character-taste">
    <div className="stats-panel-heading"><h3>What draws you to them</h3><span>Private</span></div>
    {notes.loading && <p role="status">Loading your reasons…</p>}
    {notes.error && <p role="alert">{notes.error}</p>}
    {!notes.loading && !notes.error && <>
      {active ? <>
        <div className="character-reason-options mt-3" role="group" aria-label="Explore favorite reasons">
          {patterns.map(item => <button key={item.id} type="button" aria-pressed={active.id === item.id} onClick={() => setFilter(item.id)}>
            {item.label} <span>{item.favorites.length}</span>
          </button>)}
        </div>
        <p aria-live="polite"><strong>{active.label}</strong> is a reason for {active.favorites.length} of the {annotated.length} {annotated.length === 1 ? 'favorite you’ve annotated' : 'favorites you’ve annotated'}.
          {differentMedia ? ' Those favorites appear in different media.' : differentFranchises ? ' Those favorites appear in different franchises.' : ''}
          {contrasts.size > 0 && ` ${contrasts.size} ${contrasts.size === 1 ? 'appearance is' : 'appearances are'} in titles you dropped or rated at least a point below your usual score.`}
        </p>
        <div className="stats-character-evidence">
          {evidence.map(({ character, titles }) => <div key={character.id}>
            <img src={character.imageUrl} alt="" loading="lazy" />
            <div><strong>{character.title}</strong>
              {titles.slice(0, 2).map(title => <button type="button" key={title.key} onClick={() => onSelect(title.entry)}>
                {title.entry.title} <span>{mediumLabels[title.medium]}{title.dropped ? ' · Dropped' : title.score ? ` · ${title.score}/10` : ''}</span>
                <ArrowUpRight size={12} aria-hidden="true" />
              </button>)}
            </div>
          </div>)}
        </div>
      </> : <p>Pick what made one of your characters a favorite. Add reasons for more characters to see what they have in common.</p>}
      {editedCharacter && editing ? <div className="stats-character-edit">
        <CharacterReasonPicker name={editedCharacter.title} selected={editing.reasons} disabled={saving}
          onChange={reasons => setEditing({ id: editing.id, reasons })} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="anilog-control" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save reasons'}</button>
          <button type="button" className="anilog-control" disabled={saving} onClick={() => { setEditing(null); setError(''); }}>Cancel</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </div> : <div className="stats-character-edit-list" role="group" aria-label="Add or edit favorite character reasons">
        {favorites.map(item => <button type="button" className="anilog-control" key={item.id} onClick={() => setEditing({ id: item.id, reasons: notes.values[item.id] ?? [] })}>
          <Edit3 size={14} aria-hidden="true" />{item.title}
        </button>)}
      </div>}
    </>}
  </section>;
}
