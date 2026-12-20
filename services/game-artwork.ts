// Game logs only store catalogue IDs. Keep a per-account device preference, never a custom URL.
const key = (uid:string,id:string) => 'anilog:wide:'+uid+':'+id;
export function wideGameArt(uid:string, id:string) {
  try { return localStorage.getItem(key(uid,id)) === '1'; } catch { return false; }
}
export function saveGameArt(uid:string, id:string, wide:boolean) {
  try {
    if (wide === wideGameArt(uid,id)) return;
    if (wide) localStorage.setItem(key(uid,id),'1');
    else localStorage.removeItem(key(uid,id));
    window.dispatchEvent(new CustomEvent('anilog-game-art',{detail:{uid,id,wide}}));
  } catch { /* Storage can be disabled independently of game saves. */ }
}
