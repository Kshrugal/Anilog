import { deleteField, doc, type Firestore } from 'firebase/firestore';

export const characterReasons = [
  ['dialogue', 'Dialogue'],
  ['growth', 'Growth'],
  ['relationships', 'Relationships'],
  ['rivalries', 'Rivalries'],
  ['decisions', 'Decisions'],
  ['design', 'Design'],
  ['performance', 'Performance'],
  ['moment', 'A particular moment'],
] as const;

export type CharacterReason = typeof characterReasons[number][0];
export type CharacterReasons = Record<string, CharacterReason[]>;

export function readCharacterReasons(value: unknown): CharacterReasons {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([id, reasons]) =>
    /^(?:anilist:[1-9]\d*|vndb:c[1-9]\d*)$/.test(id) && Array.isArray(reasons)
      ? [[id, characterReasons.filter(([key]) => reasons.includes(key)).map(([key]) => key)]]
      : [],
  ));
}

export function characterReasonsRef(db: Firestore, appId: string, uid: string) {
  return doc(db, `artifacts/${appId}/privateUsers/${uid}/journal/character-taste`);
}

export function characterReasonsPatch(values: CharacterReasons) {
  return Object.fromEntries(Object.entries(readCharacterReasons(values)).map(([id, reasons]) =>
    [id, reasons.length ? reasons : deleteField()]));
}
