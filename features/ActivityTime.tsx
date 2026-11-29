import { useSyncExternalStore } from 'react';

const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'always' });

function formatActivityTime(timestamp: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds === 0) return 'Just now';
  if (seconds < 60) return relativeTime.format(-seconds, 'second');
  if (seconds < 3600) return relativeTime.format(-Math.floor(seconds / 60), 'minute');
  if (seconds < 86400) return relativeTime.format(-Math.floor(seconds / 3600), 'hour');
  return relativeTime.format(-Math.floor(seconds / 86400), 'day');
}

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
function subscribe(listener: () => void) {
  listeners.add(listener);
  // Share the timer across rows. React only rerenders labels whose text changes.
  timer ??= setInterval(() => listeners.forEach(notify => notify()), 1000);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

const timestampClass = 'mt-1 block w-fit text-xs text-gray-500';

function RelativeActivityTime({ time, className }: { time: Date; className: string }) {
  const snapshot = () => formatActivityTime(time.getTime(), Date.now());
  const label = useSyncExternalStore(subscribe, snapshot, snapshot);
  return <time className={className} dateTime={time.toISOString()} title={time.toLocaleString()}>{label}</time>;
}

export function ActivityTime({ timestamp, className = timestampClass }: { timestamp?: { seconds: number; nanoseconds?: number } | null; className?: string }) {
  const time = new Date(typeof timestamp?.seconds === 'number' ? timestamp.seconds * 1000 + (timestamp.nanoseconds || 0) / 1e6 : NaN);
  return Number.isFinite(time.getTime()) ? <RelativeActivityTime time={time} className={className} /> : <span className={className}>Just now</span>;
}
