export function ActivityMediaBadge({ mediaId }: { mediaId?: string }) {
  if (!mediaId) return null;
  const isVn = mediaId.startsWith('v');
  const isManga = mediaId.startsWith('manga:');
  const kind = isVn ? 'Visual novel' : isManga ? 'Manga' : 'Anime';
  return <span title={kind} className={`mr-1 inline-block rounded border px-1 py-px align-middle text-[9px] font-semibold leading-tight ${isVn ? 'border-violet-400/25 bg-violet-500/10 text-violet-200' : isManga ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200' : 'border-white/15 bg-white/5 text-gray-300'}`}>{isVn ? 'VN' : kind}</span>;
}
