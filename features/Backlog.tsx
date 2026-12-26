import { useMemo, useState } from 'react';
import { ChevronDown, Sparkles, Undo2, X } from 'lucide-react';
import { backlog, shortlist } from '../services/backlog';
import { exactTime, type LibraryEntry } from '../services/analytics';
import { MediaPoster } from './MediaPoster';
import './backlog.css';

const media = { anime:'Anime', manga:'Manga', vn:'Visual novel', game:'Game' };
const defaults={goal:'',medium:'',status:'planned',order:'match',budget:0};
const presets=[
  {label:'Finish tonight',filters:{status:'',budget:120,order:'short'}},
  {label:'Next in a series',filters:{goal:'series'}},
  {label:'Short VN',filters:{medium:'vn',budget:300,order:'short'}},
  {label:'Waiting 90+ days',filters:{goal:'waiting',order:'old'}},
];
type Props={library:LibraryEntry[]; open:(entry:any)=>void};

export function Backlog({library,open,compact=false}:Props & {compact?:boolean}) {
  const [expanded,toggle]=useState(!compact);
  return <section aria-label="Backlog picker" className="backlog-picker anilog-surface">
    <button type="button" className="backlog-heading" aria-expanded={expanded} onClick={()=>toggle(!expanded)}>
      <Sparkles size={18}/><span>{compact?'Pick my next title':'From your backlog'}</span>
      <ChevronDown size={17} className={expanded?'rotate-180':''}/>
    </button>
    {expanded && <Choices library={library} open={open}/>}
  </section>;
}

function Choices({library,open}:Props) {
  const [filters,set]=useState(defaults);
  const [skipped,skip]=useState<string[]>([]);
  const [count,show]=useState(3);
  const rows=useMemo(()=>backlog(library),[library]);
  const {medium,status,order,budget}=filters;
  const matches=shortlist(rows,medium,status,order,budget,skipped,filters.goal);
  const known=matches.filter(r=>r.minutes!==null);
  const total=known.reduce((n,r)=>n+(r.minutes||0),0);
  const update=(patch:Partial<typeof defaults>)=>{set({...filters,...patch});show(3);};
  return <div className="space-y-3 pb-4">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Quick picks">
      {presets.map(({label,filters:patch})=>{
        const options={...defaults,...patch};
        const active=Object.keys(defaults).every(key=>filters[key]===options[key]);
        return <button key={label} type="button" className="anilog-control aria-pressed:bg-white/15"
          aria-pressed={active} onClick={()=>update(active?defaults:options)}>{label}</button>;
      })}
    </div>
    <div className="backlog-controls">
      <select aria-label="Backlog medium" className="anilog-control" value={medium} onChange={e=>update({medium:e.target.value})}>
        <option value="">All media</option>{Object.entries(media).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      <select aria-label="Backlog status" className="anilog-control" value={status} onChange={e=>update({status:e.target.value,goal:""})}>
        <option value="">All unfinished</option><option value="planned">Planned</option><option value="paused">Paused</option><option value="watching">In progress</option>
      </select>
      <select aria-label="Backlog order" className="anilog-control" value={order} onChange={e=>update({order:e.target.value})}>
        <option value="match">Best matches</option><option value="short">Shortest first</option><option value="old">Oldest update</option><option value="recent">Latest update</option>
      </select>
      <select aria-label="Time to finish" className="anilog-control" value={budget} onChange={e=>update({budget:Number(e.target.value)})}>
        <option value="0">Any length</option>{[30,60,120,300,600,1200].map(n=><option key={n} value={n}>Finish in ≤ {exactTime(n)}</option>)}
      </select>
    </div>
    {filters.goal && <button className="flex items-center gap-2 text-xs text-gray-300 min-h-10" onClick={()=>update({goal:''})}>
      {filters.goal==='series'?'Planned titles in a series you’ve started':'Planned titles last updated at least 90 days ago'} <X size={14} aria-label="Remove filter"/>
    </button>}
    <div className="backlog-summary">
      <span role="status">{matches.length} {matches.length===1?'title':'titles'}{known.length>0 && ' · ~'+exactTime(total)+' left ('+known.length+' estimated)'}</span>
      {skipped.length>0 && <button type="button" onClick={()=>skip(skipped.slice(0,-1))}><Undo2 size={14}/>Undo skip ({skipped.length})</button>}
    </div>
    {matches.length>0 ? <div className="backlog-grid">{matches.slice(0,count).map(row=>
      <article key={row.id}>
        <button type="button" className="backlog-choice" onClick={()=>open(row.item)}>
          <MediaPoster src={row.imageUrl} alt="" kind={row.medium==='game'?'game':undefined} className="object-cover"/>
          <span>
            <small>{media[row.medium]} · {row.label}</small>
            <strong>{row.title}</strong>
            <span>{row.progress} · {row.detail}</span>
            {filters.goal==='series' ? <em>{row.series}</em> : filters.goal==='waiting' ? <em>Last updated {new Date(row.updated).toLocaleDateString()}</em> : row.reason && <em>{row.reason}</em>}
          </span>
        </button>
        <button type="button" className="backlog-skip" aria-label={'Skip '+row.title} title="Skip for now" onClick={()=>skip([...skipped,row.id])}><X size={15}/></button>
      </article>
    )}</div> : <p>{rows.length ? 'No titles match these choices.' : 'Add a title to Planned or pause one to see it here.'}</p>}
    <div className="backlog-summary">
      {matches.length>count && <button className="anilog-control" type="button" onClick={()=>show(count+6)}>More picks</button>}
      {rows.length>0 && <button type="button" onClick={()=>{update({...defaults,status:''});skip([]);}}>Show all unfinished</button>}
      <details><summary>How picks work</summary>
        <p>Favorites, above-average scores, shared series, tags and creators can lift a title. Low scores and drops count against similar picks. High priority gives a boost. Titles without a match still appear.</p>
        <p>Time limits use available anime runtimes and visual novel estimates, accounting for progress and skipped filler. Titles without estimates only appear under Any length. Skips last until you close this picker.</p>
      </details>
    </div>
  </div>;
}
