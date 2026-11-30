import React, { useMemo, useState } from 'react';
import { Search, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { entryId, exactTime, mangaEntry, visualNovel, type LibraryEntry, type timeFor } from '../services/analytics';

export function RuntimeAudit({ entries, times, onSelect, format = 'all', initialFilter = 'all' }: { entries: LibraryEntry[]; times: Record<string, ReturnType<typeof timeFor>>; onSelect: (entry: LibraryEntry) => void; format?: string; initialFilter?: 'all' | 'missing' }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>(initialFilter);
  const [page, setPage] = useState(0);
  const rows = useMemo(() => entries.filter(entry => {
    const time = times[entryId(entry)];
    if (!String(entry.title || '').toLocaleLowerCase().includes(search.toLocaleLowerCase())) return false;
    const manga = mangaEntry(entry), anime = !manga && !visualNovel(entry);
    switch (filter) {
      case 'missing': return time.unknown || (anime && !time.duration);
      case 'films': return anime && time.film;
      case 'series': return anime && !time.film;
      case 'manga': return manga;
      case 'open': return manga && !time.chapterTotal;
      default: return true;
    }
  }).sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''))), [entries, times, search, filter]);
  const pages = Math.max(1, Math.ceil(rows.length / 25));
  const current = Math.min(page, pages - 1);
  return <section className="stats-panel space-y-4">
    <div className="stats-panel-heading"><h2>{format === 'manga' ? 'Chapter audit' : format === 'all' ? 'Runtime & progress audit' : 'Runtime audit'}</h2><span>{rows.length.toLocaleString()} matching</span></div>
    <div className="stats-controls">
      <label className="anilog-search-field"><Search size={16} aria-hidden="true" /><input aria-label="Search audit" placeholder="Search titles" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} className="anilog-control" /></label>
      <select aria-label="Audit filter" value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }} className="anilog-control">
        <option value="all">All listings</option>
        {format !== 'manga' && <option value="missing">Missing time data</option>}
        {(format === 'all' || format === 'anime') && <><option value="films">Films</option><option value="series">Series & specials</option></>}
        {format === 'all' && <option value="manga">Manga</option>}
        {(format === 'all' || format === 'manga') && <option value="open">Open chapter totals</option>}
      </select>
    </div>
    <div className="space-y-2">{rows.slice(current * 25, (current + 1) * 25).map(entry => {
      const time = times[entryId(entry)];
      const manga = mangaEntry(entry), vn = visualNovel(entry);
      const category = manga ? 'Manga' : vn ? 'Visual novel' : time.film ? 'Anime film' : 'Anime';
      return <article key={entryId(entry)} className="stats-runtime-row">
        <div className="min-w-0"><span className="block text-xs text-gray-400">{category}</span>
          <button onClick={() => onSelect(entry)} className="min-h-8 text-left text-sm font-semibold text-white [overflow-wrap:anywhere] hover:underline">{entry.title}</button>
        </div>
        <dl className="stats-runtime-values">{manga ? <>
          <div><dt>Chapters read</dt><dd>{time.chapters.toLocaleString()}</dd></div>
          <div><dt>Total chapters</dt><dd>{time.chapterTotal ? time.chapterTotal.toLocaleString() : <span className="text-gray-400">Open / unknown</span>}</dd></div>
        </> : <>
          <div><dt>Full runtime</dt><dd>{vn ? <span className="text-gray-400">Not inferred</span> : time.fullMinutes !== null ? exactTime(time.fullMinutes) : <span className="text-amber-200">Unavailable</span>}</dd></div>
          <div><dt>Counted time</dt><dd>{time.unknown ? <span className="text-amber-200">{vn ? 'Not logged' : 'Unknown'}</span> : exactTime(time.minutes)}</dd></div>
        </>}</dl>
        <details className="stats-runtime-details">
          <summary>Calculation &amp; source</summary>
          <p>{manga ? `Chapters use saved reading progress.${time.chapterSource && !time.sourceUrl ? ` Total from the saved library entry.` : ''}${time.minutes ? ` Recorded reading time is ${exactTime(time.minutes)}.` : ''}` : vn ? time.basis : time.duration ? `${time.episodes} × ${time.duration} min · ${time.source}${time.film ? ' · Film' : ' per episode'}` : 'Runtime not available; no 24-minute assumption'}</p>
          {time.sourceUrl && <a href={time.sourceUrl} target="_blank" rel="noreferrer" className="stats-link inline-flex items-center gap-1 min-h-8">{manga ? time.chapterSource : time.source}<ExternalLink size={11} aria-hidden="true" /></a>}
        </details>
      </article>;
    })}</div>
    {!rows.length && <p className="text-sm text-gray-400 py-4">No matching listings.</p>}
    <div className="flex flex-wrap items-center justify-between border-t border-white/10 pt-3 gap-2 text-xs text-gray-300"><span>{rows.length ? `${current * 25 + 1}–${Math.min((current + 1) * 25, rows.length)} of ${rows.length}` : '0 listings'}</span>{pages > 1 && <div className="flex items-center gap-2"><button aria-label="Previous runtime page" title="Previous page" disabled={!current} onClick={() => setPage(current - 1)} className="grid size-11 place-items-center rounded-lg hover:bg-white/5 disabled:opacity-30"><ChevronLeft size={17} /></button><span>{current + 1} / {pages}</span><button aria-label="Next runtime page" title="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="grid size-11 place-items-center rounded-lg hover:bg-white/5 disabled:opacity-30"><ChevronRight size={17} /></button></div>}</div>
    <details className="stats-disclosure text-xs"><summary>What the audit counts</summary><div className="space-y-2 px-4 pb-3 text-gray-300">
      {(format === 'all' || format === 'anime') && <p>Anime time uses recorded progress and the catalogue’s typical episode duration, including time such as credits.</p>}
      {(format === 'all' || format === 'vn') && <p>Visual novel time comes from logged playtime.</p>}
      {(format === 'all' || format === 'manga') && <p>Manga uses saved chapter progress and shows total chapters when a finished length is available.</p>}
    </div></details>
  </section>;
}
