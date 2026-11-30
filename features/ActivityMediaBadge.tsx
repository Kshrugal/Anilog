export function ActivityMediaBadge({ mediaId }: { mediaId?: string }) {
  if (!mediaId) return null;
  const isVn = mediaId.startsWith('v');
  return <span title={isVn ? 'Visual novel' : 'Anime'} className={`mr-1 inline-block rounded border px-1 py-px align-middle text-[9px] font-semibold leading-tight ${isVn ? 'border-violet-400/25 bg-violet-500/10 text-violet-200' : 'border-white/15 bg-white/5 text-gray-300'}`}>{isVn ? 'VN' : 'Anime'}</span>;
}
