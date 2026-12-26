import React from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Check, Gamepad2, Loader2, Tv } from 'lucide-react';
import { profileMediaType, profileProgress } from '../services/profile';
import { progressCommand } from '../services/home-library';
import './home.css';

export function HomeResume({ entries, selected, onSelect, onOpen, onIncrement, pending, theme }) {
  if (!selected) return null;
  const kind = profileMediaType(selected);
  const vn = kind === 'vn', game = kind === 'game', reading = !game && kind !== 'anime';
  const journal = selected.vnJournal;
  const bookmark = vn && Array.isArray(journal?.runs) ? journal.runs.find(run => run?.id === journal.activeId)?.bookmark : '';
  const total = vn ? 100 : Math.max(0, Number(selected.totalEpisodes) || 0);
  const progress = Math.max(0, Number(selected.watchedEpisodes) || 0);
  const percent = total ? Math.min(100, progress / total * 100) : 0;
  return <section aria-label="Resume your library" className="relative w-full h-64 sm:h-56 lg:h-auto lg:min-h-56 rounded-3xl overflow-hidden shadow-2xl group cursor-pointer border border-white/10">
    {selected.imageUrl && <img src={selected.imageUrl} className="anilog-poster-motion absolute inset-0 w-full h-full object-cover opacity-60" alt="" referrerPolicy="no-referrer" />}
    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent pointer-events-none" />
    <button type="button" className="home-resume-open" aria-label={`Open ${selected.title}`} title={`Open ${selected.title}`} onClick={() => onOpen(selected)} />
    {entries.length > 1 && <label className="home-resume-switcher"><select className="anilog-control" aria-label="Resume title" value={String(selected.id)} onChange={event => onSelect(event.target.value)}>{entries.map((entry, index) => <option value={String(entry.id)} key={entry.id}>{index + 1}/{entries.length} · {entry.title}</option>)}</select></label>}
    <div className="home-resume-content">
      <p className={`text-xs font-bold uppercase mb-2 flex items-center gap-2 ${theme.accentText}`}>{game ? <Gamepad2 size={14} /> : reading ? <BookOpen size={14} /> : <Tv size={14} />}{game ? 'Continue Playing' : reading ? 'Continue Reading' : 'Continue Watching'}</p>
      <h3 className={`text-2xl sm:text-3xl font-black text-white sm:line-clamp-1 ${bookmark || selected.airingHint ? 'mb-1 line-clamp-1' : 'mb-4 line-clamp-2'}`}>{selected.title}</h3>
      {selected.airingHint && <p className="mb-2 text-xs text-gray-100">{selected.airingHint}</p>}
      {typeof bookmark === 'string' && bookmark && <p className="mb-3 truncate text-xs text-gray-200">Pick up at: {bookmark}</p>}
      <div className="home-resume-footer"><div className="home-resume-progress"><span>{profileProgress(selected)}</span>{!game && <div className="home-resume-track" role="progressbar" aria-label={`${selected.title} progress`} aria-valuemin={0} aria-valuemax={total || undefined} aria-valuenow={total ? Math.min(total, progress) : undefined} aria-valuetext={profileProgress(selected)}><motion.div initial={false} animate={{ scaleX: percent / 100 }} className={`h-full origin-left ${theme.progressbar}`} /></div>}</div>
        <button type="button" className="home-log-progress" disabled={pending} aria-label={`${progressCommand(selected)} for ${selected.title}`} onClick={() => game ? onOpen(selected) : onIncrement(selected)}>{pending ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}{pending ? 'Saving...' : progressCommand(selected)}</button>
      </div>
    </div>
  </section>;
}
