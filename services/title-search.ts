const words = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, mark => mark==='\u3099'||mark==='\u309a'?mark:'').normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

function distance(a: string, b: string) {
  // Adjacent swaps count as one typo, as in "nartuo".
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  rows[0] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

// Fast path for joined titles and incomplete words. At most one edit or transposition.
function oneEdit(a:string,b:string) {
  if (Math.abs(a.length-b.length)>1) return false;
  let i=0;
  while (i<a.length && a[i]===b[i]) i++;
  if (i===a.length) return true;
  if (a.length!==b.length) return a.slice(i+Number(a.length>b.length))===b.slice(i+Number(b.length>a.length));
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}

function titleScore(query: string[], title: string) {
  const tokens = words(title).slice(0, 30);
  const needle = query.join(''), candidate = tokens.join('');
  if (!needle || !candidate) return 0;
  if (needle === candidate) return 100;
  // Match season numbers as numbers, including "S2" vs "S20".
  const numbers:string[]=tokens.join(' ').match(/\d+/g) || [];
  if ((query.join(' ').match(/\d+/g) || []).some(n=>!numbers.includes(n))) return 0;
  if (candidate.startsWith(needle)) return 96;
  // Treat punctuation and missing spaces alike when correcting a short title.
  if (needle.length>=4 && needle.length<=40 && Math.abs(candidate.length-needle.length)<=1 &&
      needle.replace(/\D/g,'')===candidate.replace(/\D/g,'') && oneEdit(needle,candidate)) return 92;
  // Common romanization variants, such as shounen/shonen and Toukyou/Tokyo.
  const simplify = (name: string) => name.replace(/ou/g, 'o').replace(/uu/g, 'u');
  if (needle.length >= 4 && simplify(candidate).includes(simplify(needle))) return 93;
  if (needle.length >= 3 && tokens.length >= 3 && tokens.map(word=>word[0]).join('') === needle) return 90;
  if (candidate.includes(needle)) return 91;
  const total = query.reduce((score, token) => score + Math.max(0, ...tokens.map(word => {
    if (word.startsWith(token)) return token.length > 2 || word === token ? 95 : 65;
    if (token.length < 4 || token.length>40 || token.length > word.length+2) return 0;
    if (word.length > token.length+1) return oneEdit(token,word.slice(0,token.length)) ? 80 : 0;
    const edits = distance(token, word);
    return edits <= (token.length >= 7 ? 2 : 1) ? 88 - edits * 5 : 0;
  })), 0);
  return total / query.length;
}

type SearchTitle = { id: string; title?: string; canonicalTitle?: string; titles?: Record<string, unknown>; synonyms?: string[]; alternateTitle?: string; popularity?: number; mediaType?:string; anilistId?:number|string };

export function rankTitles<T extends SearchTitle>(term: string, titles: T[], saved?:ReadonlyMap<string,unknown>) {
  const query = words(term.slice(0,180)).slice(0, 15);
  const joined = query.join('');
  const ranked = titles.map(title => {
    const primary = title.title || title.canonicalTitle || '';
    const names = new Set([primary, title.canonicalTitle, title.alternateTitle, ...Object.values(title.titles || {}), ...(Array.isArray(title.synonyms) ? title.synonyms.slice(0,25) : [])]);
    const exact = typeof primary==='string' && words(primary).join('')===joined;
    const score = Math.max(0, ...[...names].filter((name): name is string => typeof name === 'string').map(name => titleScore(query, name)));
    return {title, score, exact};
  }).sort((a,b)=>b.score-a.score || Number(b.exact)-Number(a.exact) ||
    Number(!!saved?.has(b.title.id))-Number(!!saved?.has(a.title.id)) ||
    (a.score>0 ? (b.title.popularity||0)-(a.title.popularity||0) : 0));
  // Only merge verified provider identities. Same-name adaptations and editions stay separate.
  const seen = new Set<string>();
  return ranked.filter(({title})=>{
    const medium=title.mediaType || (String(title.id).startsWith('manga:')?'manga':'anime');
    const key=medium+':'+(['anime','manga'].includes(medium) && /^[1-9]\d*$/.test(String(title.anilistId)) ? 'anilist:'+title.anilistId : String(title.id).replace(/^manga:/,'anilist:'));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function findSimilarTitles<T extends SearchTitle>(term: string, load: (term: string) => Promise<T[]>, signal: AbortSignal, candidates?: () => Promise<T[]>) {
  const results = await load(term);
  const tokens = words(term).sort((a, b) => b.length - a.length);
  const first = tokens[0] || '';
  const alternatives = tokens.length > 1
    ? [...tokens.filter(word => word.length >= 3).slice(0, 2), first.slice(0, 3)]
    : [first.slice(0, Math.max(3, Math.floor(first.length * 0.55))), first.length >= 6 ? first.slice(-3) : ''];
  const matches = (items: T[]) => rankTitles(term, items).filter(item => item.score >= 73);
  const close = matches(results);
  if (close.length && (first.length > 4 || close[0].score === 100)) return results;

  const found = new Map(results.map(title => [title.id, title]));
  if (candidates && !signal.aborted) {
    try {
      for (const { title } of matches(await candidates())) if (!found.has(title.id)) found.set(title.id, title);
    } catch { /* Provider matches still work if popular title lookup is unavailable. */ }
  }
  if (close.length || found.size > results.length) return [...found.values()];
  const probes = [...new Set(alternatives)].filter(value => value.length >= 3 && value !== term.toLowerCase()).slice(0, 2);
  for (const probe of probes) {
    if (signal.aborted) break;
    try {
      const suggestions = await load(probe);
      for (const { title } of matches(suggestions)) found.set(title.id, title);
      if (found.size > results.length) break;
    } catch {
      // Keep the provider's original results when an optional recovery request fails.
      break;
    }
  }
  return [...found.values()];
}
