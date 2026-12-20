import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { readOptions, saveOptions } from '../services/account-options';

export function GamePrivacy({ db, appId, uid }: { db: Firestore; appId: string; uid: string }) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'failed' | 'unavailable'>('loading');
  useEffect(() => {
    let active = true;
    readOptions(db, appId, uid).then(options => {
      if (active) { setEnabled(options.postGames); setState('ready'); }
    }).catch(() => { if (active) setState('unavailable'); });
    return () => { active = false; };
  }, [db, appId, uid]);

  async function change(postGames: boolean) {
    setState('saving');
    try {
      await saveOptions(db, appId, uid, { postGames });
      setEnabled(postGames);
      setState('ready');
    } catch { setState('failed'); }
  }

  return <section className="account-panel">
    <h3>Game activity</h3>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={enabled} disabled={state !== 'ready' && state !== 'failed'}
        onChange={event => change(event.target.checked)} />
      Post manual game updates to followers by default
    </label>
    <p className="text-xs text-gray-400">Profile visibility follows your library settings. You can change it before each save. Hidden games, bulk edits and Steam imports or syncs stay quiet.</p>
    <p role="status" className="text-xs text-gray-300">{{ ready: '', saving: 'Saving…', loading: 'Loading…', unavailable: 'Couldn’t load your preference.', failed: 'Couldn’t save. Please try again.' }[state]}</p>
  </section>;
}
