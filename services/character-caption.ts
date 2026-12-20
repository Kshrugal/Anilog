// Public, readable display titles also work in clients that predate character cards.
// Keep the canonical catalogue ID for linking and comparisons.
export const media = ['Anime','Manga','Visual novel','Game','Other'];
export const roles = ['Protagonist','Antagonist','Supporting','Ensemble'];
export type Caption = {name:string;medium:string;role:string;work:string;reason:string};
export function parseCaption(title:string):Caption {
  const [name,meta,reason=''] = title.split('\n');
  const match = /^\[([^\]]+)\](?: (.*))?$/.exec(meta || '');
  const [medium,role=''] = (match?.[1] || '').split(' · ');
  if (!match || !media.includes(medium) || (role && !roles.includes(role))) {
    return {name:title,medium:'',role:'',work:'',reason:''};
  }
  return {name,medium,role,work:match[2] || '',reason};
}
export function captionText({name,medium,role,work,reason}:Caption) {
  if (!medium && !role && !work && !reason) return name;
  return name.replace(/[\r\n]/g,' ')+'\n['+(medium || 'Other')+(role?' · '+role:'')+']'+
    (work?' '+work.replace(/[\r\n]/g,' '):'')+(reason?'\n'+reason.replace(/[\r\n]/g,' '):'');
}
export function moveFavorite<T>(items:T[],from:number,to:number) {
  if (from<0 || from>=items.length || to<0 || to>=items.length || from===to) return items;
  const result = items.slice();
  result.splice(to,0,...result.splice(from,1));
  return result;
}
