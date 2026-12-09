import React, { useEffect, useRef, useState } from 'react';
import { deleteDoc, doc, getDocFromServer, setDoc, type Firestore } from 'firebase/firestore';
import { resolveAnimeSeries, seriesRatingPath, SERIES_RATING_KIND, validSeriesScore } from '../services/series-ratings';

function ScorePicker({ score, onChange }: { score: number; onChange: (value: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  return <div className="space-y-3">
    <div className="flex justify-between text-xs font-bold uppercase tracking-widest text-gray-400">
      <span>Score</span><output className={score > 0 ? 'text-yellow-300' : 'text-gray-400'}>{score || '—'}</output>
    </div>
    <div role="group" aria-label="Score out of 10" className="grid h-10 grid-cols-10 gap-1" onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(value => <button key={value} type="button" onMouseEnter={() => setHover(value)} onClick={() => onChange(value)}
        aria-label={`Rate ${value} out of 10`} aria-pressed={value === score} title={`${value}/10`}
        className={`h-10 min-w-0 rounded text-[10px] font-semibold transition-colors ${value <= (hover ?? score) ? 'bg-yellow-300 text-black shadow-sm' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}>
        {value}
      </button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
      <button type="button" aria-label="Decrease score by half a point" disabled={score <= 0} onClick={() => onChange(Math.max(0, (Math.ceil(score * 2) - 1) / 2))} className="anilog-control">−0.5</button>
      <button type="button" aria-label="Increase score by half a point" disabled={score >= 10} onClick={() => onChange(Math.min(10, (Math.floor(score * 2) + 1) / 2))} className="anilog-control">+0.5</button>
      {score > 0 && <button type="button" onClick={() => onChange(0)} className="anilog-control">Clear rating</button>}
    </div>
  </div>;
}

function SeriesRatingEditor({ db, appId, uid, entry }: { db: Firestore; appId: string; uid: string; entry: Record<string, any> }) {
  const [series, setSeries] = useState<Awaited<ReturnType<typeof resolveAnimeSeries>>>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saved, setSaved] = useState(0);
  const [score, setScore] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    setMessage('');
    async function load() {
      try {
        const resolved = await resolveAnimeSeries(entry);
        if (!active) return;
        const record = resolved && (await getDocFromServer(doc(db, seriesRatingPath(appId, uid, resolved.key)))).data();
        if (!active) return;
        const previous = validSeriesScore(record?.score) ? record.score : 0;
        setSeries(resolved);
        setSaved(previous);
        setScore(previous);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [db, appId, uid, entry, attempt]);

  async function save() {
    if (!series || loading || loadError || saving.current || score === saved || (score !== 0 && !validSeriesScore(score))) return;
    saving.current = true;
    setBusy(true);
    setMessage('');
    setSaveError(false);
    try {
      const ref = doc(db, seriesRatingPath(appId, uid, series.key));
      if (score === 0) await deleteDoc(ref);
      else await setDoc(ref, { kind: SERIES_RATING_KIND, seriesKey: series.key, title: series.title, score });
      setSaved(score);
      setMessage(score ? 'Series rating saved.' : 'Series rating cleared.');
    } catch {
      setSaveError(true);
      setMessage('Could not save your series rating. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (loading) return <p role="status" className="text-sm text-gray-300">Loading series rating…</p>;
  if (loadError) return <div className="space-y-2"><p role="alert" className="text-sm text-rose-200">Could not load the series rating.</p>
    <button type="button" className="anilog-control" onClick={() => setAttempt(value => value + 1)}>Retry</button>
  </div>;
  if (!series) return <p className="text-sm text-gray-300">AniLog couldn’t confirm a linked anime series for this title.</p>;
  return <fieldset disabled={busy} className="min-w-0 space-y-3">
    <div>
      <h4 className="break-words text-sm font-semibold text-white">{series.title}</h4>
      <p className="text-xs text-gray-300">Private score for the whole anime series.</p>
    </div>
    <ScorePicker score={score} onChange={value => { setScore(value); setMessage(''); }} />
    <button type="button" onClick={save} disabled={score === saved} className="anilog-control">{busy ? 'Saving…' : 'Save series rating'}</button>
    {message && <p role={saveError ? 'alert' : 'status'} className={`text-xs ${saveError ? 'text-rose-200' : 'text-gray-300'}`}>{message}</p>}
  </fieldset>;
}

export function TitleRatingEditor({ score, onChange, seriesEntry, db, appId, uid }: {
  score: number;
  onChange: (value: number) => void;
  seriesEntry: Record<string, any> | null;
  db: Firestore;
  appId: string;
  uid: string;
}) {
  const [scope, setScope] = useState<'title' | 'series' | null>(null);
  const showSeries = Boolean(seriesEntry) && scope === 'series';
  return <div className="min-w-0 space-y-3">
    {seriesEntry && <div role="group" aria-label="Rating scope" className="anilog-segments">
      <button type="button" aria-pressed={!showSeries} onClick={() => setScope(value => value ? 'title' : null)}>This title</button>
      <button type="button" aria-pressed={showSeries} onClick={() => setScope('series')}>Whole series</button>
    </div>}
    {!showSeries && <ScorePicker score={score} onChange={onChange} />}
    {seriesEntry && scope && <div hidden={!showSeries}>
      <SeriesRatingEditor db={db} appId={appId} uid={uid} entry={seriesEntry} />
    </div>}
  </div>;
}
