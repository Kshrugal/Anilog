import { useState } from 'react';
import { BookOpen } from 'lucide-react';

export function MediaPoster({ src, alt, className, loading = 'lazy' }: {
  src?: string; alt: string; className: string; loading?: 'eager' | 'lazy';
}) {
  const [failed, setFailed] = useState('');
  if (src && failed !== src) {
    return <img src={src} alt={alt} className={className} loading={loading} decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} />;
  }
  return <span role={alt ? 'img' : undefined} aria-label={alt ? `${alt} poster unavailable` : undefined}
    aria-hidden={alt ? undefined : true} className={`${className} grid place-items-center bg-[#171b24] text-gray-500`}>
    <BookOpen aria-hidden="true" className="size-1/3 max-h-8 max-w-8" />
  </span>;
}
