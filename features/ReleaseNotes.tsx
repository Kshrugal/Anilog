import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChartNoAxesColumn, CheckCheck, Clock3, Gamepad2, Search, Sparkles, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { hasSeenRelease, latestRelease as release, markReleaseSeen } from '../services/release-notes';

const icons = { game: Gamepad2, stats: ChartNoAxesColumn, search: Search, time: Clock3, fix: CheckCheck, new: Sparkles };

type Props = { uid: string; automatic: boolean; requested: boolean; onClose: () => void };

export function ReleaseNotes({ uid, automatic, requested, onClose }: Props) {
  const [announcing, setAnnouncing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const open = requested || (automatic && announcing);

  useEffect(() => {
    if (!automatic || requested) { setAnnouncing(false); return; }
    const announce = () => {
      if (!document.hidden && !hasSeenRelease(uid, release.sequence)) setAnnouncing(true);
    };
    announce();
    document.addEventListener('visibilitychange', announce);
    return () => document.removeEventListener('visibilitychange', announce);
  }, [uid, automatic, requested]);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    const overflow = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = 'hidden';
    markReleaseSeen(uid, release.sequence);
    return () => {
      node.close();
      document.body.style.overflow = overflow;
    };
  }, [open, uid]);

  function dismiss() {
    setAnnouncing(false);
    onClose();
  }

  if (!open) return null;
  return <dialog ref={dialog} aria-labelledby="release-heading" aria-describedby="release-label"
    className="anilog-glass anilog-panel-enter m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[420px] overflow-y-auto overscroll-contain rounded-3xl p-0 text-white backdrop:bg-black/60"
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
    <div className="relative p-5 sm:p-6" style={{ background: 'radial-gradient(ellipse at 0 0, color-mix(in srgb, var(--scene-accent) 22%, transparent), transparent 65%)' }}>
      <div id="release-label" className="flex flex-wrap items-center gap-x-2 gap-y-1 pr-8 text-xs font-medium text-gray-300">
        <span className="flex items-center gap-1.5 font-bold" style={{ color: 'color-mix(in srgb, var(--scene-accent) 42%, white)' }}>
          <Sparkles size={15} aria-hidden="true" />What’s new
        </span>
        <span aria-hidden="true">·</span>{release.month}
      </div>
      <button type="button" aria-label="Close release notes" onClick={dismiss} className="anilog-toolbar-icon absolute right-2 top-2"><X size={18} /></button>
      <h2 id="release-heading" className="mt-2 text-2xl font-extrabold tracking-tight">{release.title}</h2>
      <ul className="my-5 space-y-4">
        {release.changes.map(change => {
          const Icon = icons[change.icon];
          return <li key={change.title} className="flex items-start gap-3">
            <span className="anilog-surface grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ color: 'color-mix(in srgb, var(--scene-accent) 42%, white)' }}>
              <Icon size={17} aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold">{change.title}</h3>
              <p className="mt-0.5 text-[13px] leading-5 text-gray-300">{change.text}</p>
            </div>
          </li>;
        })}
      </ul>
      <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
        {release.action && <button type="button" className="anilog-control grow" onClick={() => { dismiss(); navigate(release.action.path); }}>
          {release.action.label}<ArrowUpRight size={15} aria-hidden="true" />
        </button>}
        <button autoFocus type="button" className="anilog-control grow !bg-white !text-black" onClick={dismiss}>Got it</button>
      </div>
    </div>
  </dialog>;
}
