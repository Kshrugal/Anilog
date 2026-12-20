import { useEffect, useRef } from 'react';

export function MoreTitles({limit,total,more}:{limit:number;total:number;more:()=>void}) {
  const button=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if (!button.current || limit>=total || !('IntersectionObserver' in window)) return;
    const observer=new IntersectionObserver(entries=>{
      if (entries.some(e=>e.isIntersecting)) {observer.disconnect();more();}
    },{rootMargin:'450px 0px'});
    observer.observe(button.current);
    return ()=>observer.disconnect();
  },[limit,total,more]);
  return limit<total ? <button type="button" className="anilog-control mx-auto my-3" ref={button} onClick={more}>Load more · {limit} of {total}</button> : null;
}
