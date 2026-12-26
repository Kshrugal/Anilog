import { useEffect, useMemo, useState } from 'react';
import { cachedCatalogue, loadFranchiseCatalogue } from '../services/franchise-catalogue';
import type { Catalogue } from '../services/franchises';

export function useFranchiseCatalogue(entries: Record<string, any>[]) {
  const [catalogue, setCatalogue] = useState<Catalogue>(cachedCatalogue);
  const [state, setState] = useState({ loading: false, error: '', done: 0, total: 0 });
  const [attempt, setAttempt] = useState(0);
  const externalEntries = useMemo(() => entries.filter(entry => entry.mediaType !== 'game'), [entries]);
  // IDs, rather than live progress/rating changes, determine public metadata needs.
  const key = useMemo(() => externalEntries.map(e => `${e.provider || ''}:${e.kitsuId || e.id}:${e.anilistId || ''}`).sort().join('|'), [externalEntries]);
  useEffect(() => {
    let active = true;
    if (!externalEntries.length) { setState({ loading: false, error: '', done: 0, total: 0 }); return; }
    setState({ loading: true, error: '', done: 0, total: externalEntries.length });
    loadFranchiseCatalogue(externalEntries, progress => { if (active) setState({ loading: true, error: '', ...progress }); }).then(value => {
      if (active) { setCatalogue(value); setState(s => ({ ...s, loading: false })); }
    }).catch(error => { if (active) { setCatalogue(cachedCatalogue()); setState(s => ({ ...s, loading: false, error: error.message || 'Some catalogue relationships are unavailable.' })); } });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  return { catalogue, state, retry: () => setAttempt(value => value + 1) };
}
