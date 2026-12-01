import { finite, statusOf, type LibraryEntry } from './analytics';
import { mediaKey, type Catalogue } from './franchises';
import { profileMediaType } from './profile';
import type { CharacterTitleLinks } from './profile-artwork';
import type { ProfileIdentity } from './profile-identity';
import { tasteScore, type analyzeTaste, type tasteStories } from './taste';
import { tasteEvidenceLimit, type TasteEvidence } from './taste-ai-protocol';

type TasteModel = ReturnType<typeof analyzeTaste>;
type Stories = ReturnType<typeof tasteStories>;
type EvidenceCard = { data: TasteEvidence; entry?: LibraryEntry; catalogueId?: number };

export function buildTasteEvidence(entries: LibraryEntry[], format: string, model: TasteModel, stories: Stories,
  characters: ProfileIdentity['showcases']['characters'], catalogue: Catalogue, links?: CharacterTitleLinks) {
  const names = new Map(characters.map(character => [character.id, character.title]));
  const aliases = new Map(Object.values(catalogue).flatMap(node => (node.aliases || []).map(alias => [alias, node.key] as const)));
  const cards = new Map<string, EvidenceCard>();
  const titleKeys = new Set<string>();
  function addFact(title: string, facts: string, key = title) {
    if (cards.size < tasteEvidenceLimit && !cards.has(key)) cards.set(key, { data: { id: `E${cards.size + 1}`, title, facts } });
  }
  function addTitle(entry: LibraryEntry) {
    if (cards.size >= tasteEvidenceLimit || typeof entry.title !== 'string' || !entry.title.trim() || entry.isAdult || entry.attributes?.isAdult) return;
    const originalKey = mediaKey(entry);
    const knownKeys = model.keys.get(entry) ?? [originalKey];
    const key = knownKeys.map(candidate => aliases.get(candidate) || candidate).find(candidate => candidate.startsWith('anilist:')) || originalKey;
    if (titleKeys.has(key)) return;
    titleKeys.add(key);
    const titleCharacters = stories.characters.find(appearance => appearance.entry === entry || appearance.key === key)?.matches
      .flatMap(id => {
        const name = names.get(id);
        if (!name) return [];
        const roles = new Set((links?.[id] || []).filter(link => link.titleId === key).map(link => link.role).filter(Boolean));
        return [roles.size === 1 ? `${name} (${[...roles][0]})` : name];
      }) || [];
    const tags = Array.isArray(entry.genres) ? entry.genres.filter((tag): tag is string => typeof tag === 'string').slice(0, 5) : [];
    const repeats = Math.min(999, Math.floor(finite(entry.repeatCount)));
    const score = tasteScore(entry);
    const data: TasteEvidence = { id: `E${cards.size + 1}`, title: entry.title, medium: profileMediaType(entry), status: statusOf(entry),
      ...(score ? { score } : {}), ...(repeats ? { repeats } : {}), ...(model.favorites.has(entry) ? { favorite: true } : {}),
      ...(tags.length ? { themes: tags } : {}), ...(titleCharacters.length ? { characters: titleCharacters } : {}),
    };
    const catalogueId = Number(/^anilist:(\d+)$/.exec(key)?.[1]);
    cards.set(key, { data, entry, ...(catalogueId ? { catalogueId } : {}) });
  }

  const scoped = entries.filter(entry => format === 'all' || profileMediaType(entry) === format);
  for (const row of model.media) {
    if (!row.started && !row.rated || format !== 'all' && row.id !== format) continue;
    addFact(`${row.label} library counts`, `${row.started} started, ${row.rated} rated, ${row.dropped} dropped${row.mean == null ? '' : `, average ${row.mean.toFixed(2)}/10`}. Counts cover the full current selection.`);
  }
  if (names.size) addFact('Favorite characters', [...names.values()].map(name => name.slice(0, 40)).join(', ').slice(0, 240));
  stories.characters.slice(0, 4).forEach(appearance => addTitle(appearance.entry));
  for (const pair of stories.adaptations.slice(0, 2)) {
    addTitle(pair.source.entry);
    addTitle(pair.adaptation.entry);
    addFact('Verified adaptation comparison', `${pair.source.entry.title} (${pair.source.medium}, ${pair.source.score}/10) is the source of ${pair.adaptation.entry.title} (${pair.adaptation.medium}, ${pair.adaptation.score}/10).`, pair.key);
  }
  const samples = (['anime', 'manga', 'vn'] as const).map(medium => {
    const pool = scoped.filter(entry => profileMediaType(entry) === medium);
    const scored = pool.filter(tasteScore).sort((a, b) => tasteScore(b) - tasteScore(a));
    const favorite = pool.find(entry => model.favorites.has(entry));
    const dropped = [...pool].filter(entry => statusOf(entry) === 'dropped').sort((a, b) => tasteScore(a) - tasteScore(b))[0];
    const revisited = stories.revisits.find(item => item.medium === medium)?.entry;
    const planned = model.plans.find(entry => profileMediaType(entry) === medium);
    return [favorite, scored[0], dropped, planned, revisited, scored.at(-1)];
  });
  for (let index = 0; index < 6; index++) {
    for (const sample of samples) if (sample[index]) addTitle(sample[index]);
  }
  for (const entry of model.plans.slice(0, 3)) addTitle(entry);
  return [...cards.values()];
}

export async function addCatalogueThemes(cards: EvidenceCard[], signal: AbortSignal) {
  const ids = [...new Set(cards.flatMap(card => card.catalogueId && card.entry && statusOf(card.entry) !== 'planned' ? [card.catalogueId] : []))].slice(0, 18);
  if (!ids.length) return cards;
  const response = await fetch('https://graphql.anilist.co', {
    method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]), headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query ($ids: [Int]) { Page(perPage: 18) { media(id_in: $ids, isAdult: false) { id tags { name rank isGeneralSpoiler isMediaSpoiler isAdult } } } }', variables: { ids } }),
  });
  if (!response.ok) return cards;
  const payload = await response.json();
  const themes = new Map<number, string[]>((payload?.data?.Page?.media || []).map(item => [
    item.id, (item.tags || []).filter(tag => tag.rank >= 60 && tag.isGeneralSpoiler === false && tag.isMediaSpoiler === false && tag.isAdult === false)
      .sort((a, b) => b.rank - a.rank).slice(0, 4).map(tag => tag.name),
  ]));
  return cards.map(card => {
    const tags = themes.get(card.catalogueId ?? 0);
    return tags?.length ? { ...card, data: { ...card.data, themes: [...new Set([...tags, ...(card.data.themes || [])])].slice(0, 7) } } : card;
  });
}
