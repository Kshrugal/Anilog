import { useEffect, useState } from 'react';
import { onSnapshot, setDoc, type Firestore } from 'firebase/firestore';
import { characterReasonsPatch, characterReasonsRef, readCharacterReasons, type CharacterReason, type CharacterReasons } from '../services/character-reasons';

export type ReasonAccount = { db: Firestore; appId: string; uid: string };
const emptyReasons: CharacterReasons = {};

export function useCharacterReasons(account?: ReasonAccount) {
  const { db, appId, uid } = account || {};
  const [state, setState] = useState({ uid: '', values: emptyReasons, error: '' });
  useEffect(() => {
    if (!db || !appId || !uid) return;
    return onSnapshot(characterReasonsRef(db, appId, uid), snapshot => {
      setState({ uid, values: readCharacterReasons(snapshot.data()), error: '' });
    }, () => setState({ uid, values: emptyReasons, error: 'Favorite reasons could not be loaded.' }));
  }, [db, appId, uid]);
  const current = state.uid === uid ? state : null;
  async function save(id: string, reasons: CharacterReason[]) {
    if (!db || !appId || !uid) return;
    await setDoc(characterReasonsRef(db, appId, uid), characterReasonsPatch({ [id]: reasons }), { merge: true });
  }
  return { values: current?.values ?? emptyReasons, loading: Boolean(uid && !current), error: current?.error || '', save };
}
