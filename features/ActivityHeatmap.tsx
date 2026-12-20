import { useEffect, useMemo, useState } from 'react';
import { collection, getDocsFromServer, limit, orderBy, query, startAfter, where, type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore';
import { calendarDays } from '../services/activity-days';
import { profileMediaId } from '../services/profile';

type Props = {
  db: Firestore; appId: string; uid: string; entries: any[];
  data: any[]; cursor: QueryDocumentSnapshot | null;
};

export function ActivityHeatmap({ db, appId, uid, entries, data, cursor }: Props) {
  const [older, setOlder] = useState<QueryDocumentSnapshot[]>([]);
  const [more, setMore] = useState(Boolean(cursor));
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [today, setToday] = useState(() => new Date());
  const [selected, setSelected] = useState(59);
  useEffect(() => {
    const midnight = new Date(today);
    midnight.setHours(24, 0, 0, 0);
    const timer = window.setTimeout(() => setToday(new Date()), midnight.getTime() - Date.now() + 50);
    return () => clearTimeout(timer);
  }, [today]);

  const last = older.at(-1) || cursor;
  const days = useMemo(() => {
    const hidden = new Set(entries.filter(item => item.hiddenFromStats).map(profileMediaId));
    const events = [...data, ...older.map(row => row.data())].filter(item => !hidden.has(item.animeKitsuId));
    return calendarDays(today, events, more ? last?.get('timestamp')?.toMillis?.() : undefined);
  }, [today, data, entries, older, more, last]);

  async function loadOlder() {
    if (!last || state === 'loading') return;
    setState('loading');
    try {
      const page = await getDocsFromServer(query(collection(db, `artifacts/${appId}/public/data/activity`),
        where('userId', '==', uid), where('timestamp', '>=', days[0].date),
        orderBy('timestamp', 'desc'), startAfter(last), limit(100)));
      setOlder(rows => [...rows, ...page.docs]);
      setMore(page.size === 100);
      setState('idle');
    } catch { setState('error'); }
  }

  const label = ({ date, count, partial }: typeof days[number]) =>
    date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' +
    (partial && !count ? 'Not loaded' : (partial ? 'At least ' : '') + count + (count === 1 ? ' event' : ' events'));
  return <div className="space-y-2">
    <div className="grid grid-cols-10 gap-1 sm:grid-cols-12" role="group" aria-label="Last 60 days of activity">
      {days.map((day, index) => <button key={day.date.getTime()} title={label(day)} aria-label={label(day)}
        aria-pressed={selected === index} onFocus={() => setSelected(index)} onClick={() => setSelected(index)}
        onMouseEnter={() => setSelected(index)}
        className={`h-5 rounded-md border transition-colors aria-pressed:ring-1 aria-pressed:ring-white ${day.partial ? 'border-dashed border-white/30' : 'border-transparent'}`}
        style={{ background: day.count ? `color-mix(in srgb, var(--scene-accent, #fb7185) ${Math.min(100, 32 + day.count * 12)}%, transparent)` : day.partial ? 'transparent' : 'rgb(255 255 255 / 7%)' }} />)}
    </div>
    <p className="text-xs text-gray-300">{label(days[selected])}</p>
    {days[0].partial && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
      <span role="status">{state === 'error' ? 'Couldn’t load older activity.' : 'Dashed days may be incomplete.'}</span>
      <button className="anilog-control text-xs" disabled={state === 'loading'} onClick={loadOlder}>
        {state === 'loading' ? 'Loading…' : state === 'error' ? 'Retry' : 'Load older activity'}
      </button>
    </div>}
  </div>;
}
