import { useEffect, useRef, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const serialize = (value: Record<string, unknown>) => JSON.stringify(value, Object.keys(value).sort());

export function usePrivateAppearance(db: any, appId: string, uid: string, value: any, apply: (value: any) => void) {
  const [loaded, setLoaded] = useState('');
  const [error, setError] = useState('');
  const applyRef = useRef(apply);
  useEffect(() => { applyRef.current = apply; }, [apply]);
  const serialized = serialize(value);
  const localBaseline = useRef(serialized);
  useEffect(() => { localBaseline.current = serialized; }, [serialized]);
  const last = useRef('');
  useEffect(() => {
    setLoaded(''); setError(''); let active = true;
    if (!db || !uid) return;
    const baseline = localBaseline.current;
    getDoc(doc(db, `artifacts/${appId}/privateUsers/${uid}/settings/appearance`)).then(snapshot => {
      if (!active) return;
      if (snapshot.exists()) { last.current = serialize(snapshot.data()); applyRef.current(snapshot.data()); }
      else last.current = baseline;
      setLoaded(uid);
    }).catch(() => { if (active) setError('Private appearance preferences could not be loaded. Local preferences are unchanged.'); });
    return () => { active = false; };
  }, [db, appId, uid]);
  useEffect(() => {
    if (!uid || loaded !== uid || serialized === last.current) return;
    let active = true;
    const timer = setTimeout(() => {
      last.current = serialized;
      setDoc(doc(db, `artifacts/${appId}/privateUsers/${uid}/settings/appearance`), JSON.parse(serialized))
        .then(() => { if (active) setError(''); })
        .catch(() => {
          if (active) {
            last.current = '';
            setError('Appearance is saved locally, but account sync failed. Change a preference to retry.');
          }
        });
    }, 500);
    return () => { active = false; clearTimeout(timer); };
  }, [db, appId, uid, loaded, serialized]);
  return error;
}
