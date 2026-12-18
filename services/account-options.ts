import { doc, getDocFromServer, setDoc, type Firestore } from 'firebase/firestore';

const name = import.meta.env.VITE_DEPLOY_ENV === 'preview' ? 'site-options-preview' : 'site-options';
const options = (db: Firestore, appId: string, uid: string) =>
  doc(db, `artifacts/${appId}/privateUsers/${uid}/journal`, name);

export async function readOptions(db: Firestore, appId: string, uid: string) {
  const data = (await getDocFromServer(options(db, appId, uid))).data();
  return { postGames: data?.postGames === true, seen: Number.isSafeInteger(data?.seen) ? data.seen : 0 };
}

export function saveOptions(db: Firestore, appId: string, uid: string, patch: { postGames: boolean } | { seen: number }) {
  return setDoc(options(db, appId, uid), patch, { merge: true });
}
