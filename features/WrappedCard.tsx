import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { periodName, type Recap } from '../services/wrapped';
import { mediumName } from '../services/stats-history';

const themes={Rose:['#ff7498','#aa275c'],Aurora:['#72f5dd','#148ca3'],Iris:['#c9afff','#804bde']};
type Props={data:Recap; period:string; scope:string};
function paint(canvas:HTMLCanvasElement,{data,period,scope}:Props,color:keyof typeof themes,title:string,landmark:boolean) {
  const ctx=canvas.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  const {now,total,next}=data;
  const [accent,glow]=themes[color];
  ctx.fillStyle='#0b0b13';
  ctx.fillRect(0,0,1080,1350);
  const halo=ctx.createRadialGradient(890,275,0,890,275,810);
  halo.addColorStop(0,glow+'b0'); halo.addColorStop(1,glow+'00');
  ctx.fillStyle=halo;
  ctx.fillRect(0,0,1080,1350);
  for (let i=0;i<21;i++) {
    ctx.beginPath();
    ctx.ellipse(960,315,152+i*13,275+i*14,.54,0,Math.PI*2);
    ctx.strokeStyle=accent+'42'; ctx.lineWidth=2; ctx.stroke();
  }
  function text(value:string,x:number,y:number,size:number,ink='#fff',bold=700,max=928) {
    ctx.font=bold+' '+size+'px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle=ink;
    let content=value;
    if (ctx.measureText(value).width>max) {
      const chars=Array.from(value);
      while (chars.length && ctx.measureText(chars.join('')+'…').width>max) chars.pop();
      content=chars.join('')+'…';
    }
    ctx.fillText(content,x,y);
  }
  text('AniLog',76,114,58,accent,900);
  text('W R A P P E D',312,110,27);
  text(periodName(period),76,244,72);
  text(scope,76,306,36,'#ece6fa',500);
  const count=landmark?total:now.finished.length;
  text(count.toLocaleString(),66,555,count>=10000?140:208,'white',900);
  text(landmark?'Dated finishes to date':count===1?'Title finished':'Titles finished',76,623,42,accent);
  if (landmark) {
    text('Next milestone',76,744,34);
    text(next.toLocaleString()+' finishes',76,811,48);
    ctx.fillStyle='#ffffff24';ctx.fillRect(76,862,928,20);
    ctx.fillStyle=accent;ctx.fillRect(76,862,928*total/next,20);
  } else {
    const values=Object.values(now.mix);
    Object.keys(now.mix).forEach((key,i)=>{
      const x=76+i*237;
      text(String(values[i]),x,772,58);
      text(mediumName[key],x,826,28,'#dfdbe9',500);
      ctx.fillStyle='#ffffff24';ctx.fillRect(x,861,209,12);
      ctx.fillStyle=accent;ctx.fillRect(x,861,209*values[i]/Math.max(1,...values),12);
    });
  }
  const metrics=[[String(now.starts),'Started'],[String(now.days),'Active days'],[now.rated?now.average.toFixed(2)+'/10':'—','Mean score']];
  metrics.forEach(([number,label],i)=>{
    text(number,76+i*319,1010,54);text(label,76+i*319,1063,30,'#ddd9eb',500);
  });
  text(title?'Featured finish':'Longest active streak',76,1173,30,accent);
  text(title || now.streak+' day'+(now.streak===1?'':'s'),76,1240,48);
  text('anilog.app',76,1310,26,'#bdbbc8',500);
}

export function WrappedCard(props:Props) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [color,choose]=useState<keyof typeof themes>('Rose');
  const [feature,select]=useState('');
  const [landmark,setLandmark]=useState(false);
  const [error,fail]=useState(false);
  const [ready,setReady]=useState(false);
  const {data,period,scope}=props;
  const title=data.favorites.find(e=>String(e.kitsuId||e.id)===feature)?.title || '';
  useEffect(()=>{
    try { paint(ref.current,{data,period,scope},color,title,landmark); fail(false); setReady(true); }
    catch { fail(true); setReady(false); }
  },[data,period,scope,color,title,landmark]);
  function download() {
    try {
      const a=document.createElement('a');
      a.download='AniLog-'+(landmark?'milestones':'wrapped')+'-'+period+'.png';
      a.href=ref.current.toDataURL('image/png');
      a.click();
    } catch { fail(true); }
  }
  return <aside className="stats-panel wrap-card">
    <h2>Share card</h2>
    <canvas width="1080" height="1350" aria-label={'AniLog Wrapped for '+periodName(period)+' · '+scope} ref={ref}/>
    <div className="wrap-tools">
      <select className="anilog-control" aria-label="Card design" value={landmark?'progress':'summary'} onChange={e=>setLandmark(e.target.value==='progress')}>
        <option value="summary">Recap</option><option value="progress">Milestones</option>
      </select>
      {Object.keys(themes).map(name=><button type="button" key={name} aria-label={name} aria-pressed={color===name}
        onClick={()=>choose(name as keyof typeof themes)}><span style={{background:themes[name][0]}}/></button>)}
    </div>
    {!!data.favorites.length && <select className="anilog-control" value={feature} aria-label="Featured finish on card" onChange={e=>select(e.target.value)}>
      <option value="">Keep titles private</option>
      {data.favorites.map(e=><option key={e.kitsuId||e.id} value={e.kitsuId||e.id}>{e.title}</option>)}
    </select>}
    <button type="button" className="anilog-control" disabled={!ready} onClick={download}><Download size={16}/> Download PNG</button>
    <p>{error?'Image export unavailable in this browser.':'Only the preview above is saved. Nothing is posted.'}</p>
  </aside>;
}
