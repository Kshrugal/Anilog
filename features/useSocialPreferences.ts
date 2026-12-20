import { useEffect, useState } from 'react';
import { familyFor, normalizeIdentity, titleFallback } from '../services/franchises';

export const categories = { follow:'Follows', like:'Likes', comment:'Replies', activity:'Following activity' };
type List = 'muted'|'quiet'|'watching'|'saved';
type Choice = { id:string; label:string };
export type Preferences = { disabled:string[] } & Record<List,Choice[]>;
const defaults:Preferences = {disabled:[],muted:[],quiet:[],watching:[],saved:[]};
const eventName = 'anilog-social-preferences';
const validList = (items:unknown):Choice[] => Array.isArray(items) ? items.filter(item=>typeof item?.id==='string' && typeof item.label==='string').slice(0,200) : [];
function read(key:string) {
  const raw = JSON.parse(localStorage.getItem(key) || '{}');
  return {disabled:Array.isArray(raw.disabled)?raw.disabled.filter(k=>Object.hasOwn(categories,k)):[],
    muted:validList(raw.muted),quiet:validList(raw.quiet),watching:validList(raw.watching),saved:validList(raw.saved)};
}
export function topicFor(item:any) {
  if (!item.animeTitle || typeof item.animeTitle!=='string') return null;
  const family = familyFor([item.animeTitle]);
  const label = family?.name || titleFallback(item.animeTitle);
  const id = family?'family:'+family.id:'title:'+normalizeIdentity(label);
  return {id,label};
}
export function muted(item:any,prefs:Preferences) {
  if (prefs.muted.some(x=>x.id===item.userId)) return true;
  if (!prefs.quiet.length) return false;
  const topic = topicFor(item);
  return topic && prefs.quiet.some(x=>x.id===topic.id);
}
export function useSocialPreferences(uid:string|null) {
  const key = 'anilog:social:v1:'+uid;
  const [state,setState] = useState<{key:string;value:Preferences}>();
  const [error,setError] = useState('');
  const value = state?.key===key ? state.value : defaults;
  useEffect(()=>{
    if (!uid) return;
    const refresh = ()=>{
      try { setState({key,value:read(key)});setError(''); }
      catch { setError('Browser storage is unavailable.'); }
    };
    refresh();
    window.addEventListener('storage',refresh);
    window.addEventListener(eventName,refresh);
    return ()=>{ window.removeEventListener('storage',refresh); window.removeEventListener(eventName,refresh); };
  },[key,uid]);
  function update(next:Preferences){
    if (!uid) return;
    try { localStorage.setItem(key,JSON.stringify(next)); window.dispatchEvent(new Event(eventName)); }
    catch { setError('Could not save preferences on this browser.'); }
  }
  function toggle(list:List,choice:Choice) {
    const exists = value[list].some(x=>x.id===choice.id);
    if (!exists && value[list].length>=200) {setError('Remove an item first. This list holds 200.');return;}
    const next = {...value,[list]:exists?value[list].filter(x=>x.id!==choice.id):[choice,...value[list]]};
    if (!exists && (list==='quiet'||list==='watching')) {
      const opposite = list==='quiet'?'watching':'quiet';
      next[opposite] = value[opposite].filter(x=>x.id!==choice.id);
    }
    update(next);
  }
  function toggleCategory(category:string) {
    update({...value,disabled:value.disabled.includes(category)?value.disabled.filter(x=>x!==category):[...value.disabled,category]});
  }
  return {value,error,toggle,toggleCategory,ready:!!state && state.key===key || !!error};
}
