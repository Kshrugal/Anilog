type Index = Record<string, string>;
const indexes = new Map<string, Promise<Index>>();

function loadIndex(name: string) {
  if (!indexes.has(name)) {
    const request = fetch('/steam-vn-' + name + '.json', { signal: AbortSignal.timeout(15000) }).then(async response => {
      if (!response.ok) throw new Error();
      const { data } = await response.json();
      if (!data || !Object.keys(data).length || !Object.values(data).every(id => typeof id === 'string' && /^v[1-9]\d*$/.test(id))) throw new Error();
      return data as Index;
    }).catch(() => {
      indexes.delete(name);
      throw new Error('Could not check Steam visual novels. Please try again.');
    });
    indexes.set(name, request);
  }
  return indexes.get(name)!;
}

export const steamVnIds = () => loadIndex('ids');
export const steamStoreId = (text: string) => text.match(/^(?:https?:\/\/)?store\.steampowered\.com\/app\/([1-9]\d*)(?:[/?#].*)?$/i)?.[1];

export async function steamVnSearch(text: string) {
  const app = steamStoreId(text);
  if (app) return (await steamVnIds())[app];
  const key = text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (key.length < 4) return;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const hash = Array.from(new Uint8Array(bytes, 0, 12), n => n.toString(16).padStart(2, '0')).join('');
  const bucket = await loadIndex('aliases-' + hash[0]).catch(() => loadIndex('aliases'));
  return bucket[hash];
}
