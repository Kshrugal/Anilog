import { Backlog } from './Backlog';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { homePreferences, sectionLabels, timeOf, type Section } from '../services/discovery';
import { profileMediaId, profileProgress } from '../services/profile';
import { progressCommand } from '../services/home-library';
import { upcomingFor } from '../services/anilist';
import { MediaPoster } from './MediaPoster';
import { MediumIcon } from './TitleControls';

type Settings = ReturnType<typeof homePreferences>;
export function useDashboard(uid: string) {
  const key = 'anilog_dashboard_' + uid;
  const [layout, update] = useState(() => {
    try { return homePreferences(JSON.parse(localStorage.getItem(key) || 'null')); }
    catch { return homePreferences(); }
  });
  function save(next: Settings) {
    update(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Session only */ }
  }
  return { layout, save };
}

export function DashboardSettings({ layout, save, children }: ReturnType<typeof useDashboard> & {children?:ReactNode}) {
  const [open, setOpen] = useState(false);
  const options = useRef<HTMLDialogElement>(null);
  const move = (index: number, by: number) => {
    const order = [...layout.order];
    order.splice(index + by, 0, ...order.splice(index,1));
    save({ ...layout, order });
  };
  return <div className="dashboard-settings">
    <button type="button" className="anilog-control" aria-label="Customize Home" title="Customize Home" aria-expanded={open}
      onClick={() => { options.current?.showModal(); setOpen(true); }}><SlidersHorizontal size={16}/><span className="hidden sm:inline">Customize</span></button>
    <dialog ref={options} aria-label="Customize Home" className="dashboard-options anilog-glass" onClose={()=>setOpen(false)}
      onClick={event=>{ if(event.target===event.currentTarget) options.current?.close(); }}><div>
      <div className="flex items-center justify-between"><h3>Customize Home</h3><button className="anilog-control" onClick={() => options.current?.close()}>Done</button></div>
      <p>Choose and reorder sections on this device.</p>
      {layout.order.map((id,index) => <div className="flex items-center" key={id}>
        <label><input type="checkbox" checked={!layout.hidden.includes(id)} onChange={event => save({ ...layout,
          hidden: event.target.checked ? layout.hidden.filter(item => item !== id) : [...layout.hidden, id] })} />{sectionLabels[id]}</label>
        {[-1,1].map(by => <button className="anilog-toolbar-icon" key={by} disabled={!layout.order[index + by]}
          aria-label={`Move ${sectionLabels[id]} ${by < 0 ? 'up' : 'down'}`} onClick={() => move(index, by)}>
          {by < 0 ? <ArrowUp size={16}/> : <ArrowDown size={16}/>}</button>)}
      </div>)}
      <div className="border-t border-white/10 mt-2 pt-2">
        <label><input type="checkbox" checked={layout.carousel} onChange={() => save({ ...layout, carousel: !layout.carousel })}/>Continue as a carousel</label>
        <label><input type="checkbox" checked={layout.following} onChange={() => save({ ...layout, following: !layout.following })}/>Start activity on Following</label>
        <button className="min-h-11 text-gray-300" onClick={() => save(homePreferences())}>Restore defaults</button>
      </div>
      {open && children}
    </div></dialog>
  </div>;
}

function Shelf({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return <section className="dashboard-section">
    <div className="flex items-center justify-between"><h3>{title}</h3><div className="flex gap-1">
      {[-1,1].map(by => <button key={by} className="anilog-toolbar-icon" aria-label={`${by < 0 ? 'Previous' : 'Next'} in ${title}`}
        onClick={() => ref.current?.scrollBy({ left: by * (ref.current.clientWidth * .9), behavior: 'auto' })}>
        {by < 0 ? <ChevronLeft size={17}/> : <ChevronRight size={17}/>}</button>)}
    </div></div>
    <div ref={ref} className="dashboard-shelf" tabIndex={0} aria-label={title}>{children}</div>
  </section>;
}

type Row = { item: any; reason: string };
type AiringUpdate = {onAirings:(slots:Record<string,any>)=>void};
function UpNext({ library, open, schedule, onAirings }: AiringUpdate & { library: any[]; open: (entry:any) => void; schedule: () => void }) {
  const [result, setResult] = useState<{ key:string; rows:Row[] }>();
  const [state, setState] = useState('idle');
  const eligible = library.filter(item => /^anilist:\d+$/.test(profileMediaId(item)) && ['watching','completed'].includes(item.status))
    .sort((a,b) => Number(b.status==='watching') - Number(a.status==='watching')).slice(0,25);
  const key = eligible.map(item => profileMediaId(item) + item.status + item.watchedEpisodes).join(',');
  async function check() {
    setState('loading');
    try {
      const media = await upcomingFor(eligible.map(item => Number(profileMediaId(item).split(':')[1])));
      onAirings(Object.fromEntries(media.map(entry=>['anilist:'+entry.id, entry.nextAiringEpisode || null])));
      const rows:Row[] = [];
      for (const entry of media) {
        const source = eligible.find(item => profileMediaId(item) === 'anilist:' + entry.id);
        if (!source) continue;
        const next = entry.nextAiringEpisode;
        if (source.status === 'watching' && next && next.episode > Number(source.watchedEpisodes || 0)) {
          rows.push({item:source, reason:`Episode ${next.episode} · ${new Date(next.airingAt * 1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}`});
        }
        for (const { node, relationType } of entry.relations?.edges || []) {
          if (relationType !== 'SEQUEL' || node?.type !== 'ANIME' || node.isAdult || (source.status !== 'completed' && node.status !== 'NOT_YET_RELEASED')) continue;
          const id = 'anilist:' + node.id;
          if (library.some(item => profileMediaId(item) === id) || rows.some(row => row.item.id === id)) continue;
          rows.push({ item:{ id, kitsuId:id, mediaType:'anime', title:node.title.english || node.title.romaji, imageUrl:node.coverImage?.medium },
            reason:(node.status === 'NOT_YET_RELEASED' ? 'Upcoming sequel to ' : 'Sequel to ') + source.title });
        }
      }
      setResult({key,rows}); setState('ready');
    } catch { setState('error'); }
  }
  const stale = library.filter(item => ['playing','watching','reading','replaying'].includes(item.status) && timeOf(item) > 0 && Date.now()-timeOf(item) >= 14*86400000)
    .slice(0,4).map(item => ({item,reason: Math.floor((Date.now()-timeOf(item))/86400000)+' days since last update'}));
  const rows = result?.key === key ? result.rows : [];
  return <section className="dashboard-section anilog-surface">
    <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto">Up next</h3>
      <button className="anilog-control" onClick={schedule}>Schedule</button>
      {!!eligible.length && <button className="anilog-control" disabled={state==='loading'} onClick={check}>{state==='loading'?'Checking…':'Check releases'}</button>}
    </div>
    <p className="mt-2 text-xs text-gray-400" role="status">{state==='error'?'Couldn’t check releases. Try again.': result?.key === key && !rows.length ? 'No upcoming episodes or new sequels found for the checked titles.' : eligible.length ? 'Check episodes and sequels on AniList for up to 25 recent anime. Active titles come first.' : 'Check the schedule for new episodes.'}</p>
    <div className="dashboard-rows">{[...rows,...stale.filter(row=>!rows.some(other=>other.item.id===row.item.id))].map(({item,reason}) =>
      <button key={item.id} onClick={()=>open(item)}><strong>{item.title}</strong><span>{reason}</span></button>)}</div>
  </section>;
}

export function Dashboard({ layout, library, resume, activity, queue, open, increment, pending, go, onAirings }: AiringUpdate & {
  layout: Settings; library:any[]; resume:ReactNode; activity:ReactNode; queue:any[]; open:(item:any)=>void;
  increment:(item:any)=>void; pending:string[]; go:(page:string)=>void;
}) {
  const recent = useMemo(() => library.filter(item => !item.hiddenFromStats).sort((a,b)=>timeOf(b)-timeOf(a)), [library]);
  const enabled = layout.order.filter(id => !layout.hidden.includes(id) && (id !== 'resume' || resume) && (id !== 'activity' || activity));
  const paired = !layout.carousel && Math.abs(enabled.indexOf('resume')-enabled.indexOf('activity'))===1 && enabled.includes('resume') && enabled.includes('activity');
  const render = (id:Section) => {
    if (id==='resume' && !layout.carousel) return resume;
    if (id==='activity') return activity;
    if (id==='next') return <UpNext onAirings={onAirings} library={recent} open={open} schedule={()=>go('schedule')}/>;
    if (id==='stats') return <button className="dashboard-stats anilog-surface" onClick={()=>go('stats')}>
      {Object.entries({Titles:recent.length,'In progress':queue.filter(item=>!item.hiddenFromStats).length,Completed:recent.filter(item=>item.status==='completed').length,Planned:recent.filter(item=>item.status==='planned').length})
        .map(([label,value])=><span key={label}><strong>{value}</strong>{label}</span>)}</button>;
    if (id==='picks') return <Backlog library={recent} open={open}/>;
    const rows:Row[] = (id==='resume'?queue:recent.slice(0,10)).map(item=>({item,reason:profileProgress(item)}));
    if (!rows.length) return <p className="text-sm text-gray-400">No recent updates yet.</p>;
    return <Shelf title={sectionLabels[id]}>{rows.map(({item,reason})=><article key={item.id}>
      <button className="shelf-title" onClick={()=>open(item)}>
        <MediaPoster src={item.imageUrl} alt="" kind={item.mediaType==='game'?'game':undefined} className="object-cover"/>
        <span><MediumIcon kind={item.mediaType}/><strong>{item.title}</strong><small>{reason}</small>{id==='resume' && item.airingHint && <small>{item.airingHint}</small>}</span>
      </button>
      {id==='resume' && <button className="anilog-control w-full" disabled={pending.includes(String(item.id))}
        onClick={()=>item.mediaType==='game'?open(item):increment(item)}>{progressCommand(item)}</button>}
    </article>)}</Shelf>;
  };
  if (!enabled.length) return null;
  return <div className="dashboard-grid" data-pair={paired}>{enabled.map(id=><div className="min-w-0" key={id} data-section={id}>{render(id)}</div>)}</div>;
}
