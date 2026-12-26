import { useSocialPreferences } from './useSocialPreferences';
import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import { subscribeFollowNotices, type FollowNotice } from '../services/follows';

type Inbox = { key: string; notices: FollowNotice[]; seenAt: number; error: boolean };

export function useFollowInbox(db: Firestore | null, appId: string, userId: string | null, open: boolean) {
  const preferences = useSocialPreferences(userId);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const key = `anilog_follow_notices_seen_${appId}_${userId}`;

  useEffect(() => {
    if (!db || !userId) return;
    let seenAt = 0;
    try { seenAt = Number(localStorage.getItem(key)) || 0; } catch { /* The inbox works without storage. */ }
    setInbox({ key, notices: [], seenAt, error: false });
    const sync = (event: StorageEvent) => {
      if (event.key !== key || !event.newValue) return;
      const value = Number(event.newValue);
      if (Number.isFinite(value)) setInbox(current => current?.key === key && current.seenAt < value
        ? { ...current, seenAt: value } : current);
    };
    window.addEventListener('storage', sync);
    const stop = subscribeFollowNotices(db, appId, userId, notices => {
      setInbox(current => current?.key === key ? { ...current, notices, error: false } : current);
    }, () => {
      setInbox(current => current?.key === key ? { ...current, notices: [], error: true } : current);
    });
    return () => { stop(); window.removeEventListener('storage', sync); };
  }, [db, appId, userId, key]);

  const current = userId && inbox?.key === key ? inbox : null;
  const notices = (preferences.ready && current?.notices || []).filter(n=>!preferences.value.disabled.includes(n.kind || 'follow')
    && !preferences.value.muted.some(person=>person.id===n.userId));
  const latest = notices.find(notice => notice.direction === 'incoming' && notice.timestamp)?.timestamp;
  const latestAt = latest ? latest.seconds * 1000 + (latest.nanoseconds || 0) / 1e6 : 0;
  const unread = latestAt > (current?.seenAt ?? 0);
  useEffect(() => {
    if (!preferences.ready || !open || !unread) return;
    setInbox(current => current?.key === key ? { ...current, seenAt: Math.max(current.seenAt,latestAt) } : current);
    try { if (latestAt > (Number(localStorage.getItem(key)) || 0)) localStorage.setItem(key, String(latestAt)); } catch { /* Keep the read marker in memory. */ }
  }, [preferences.ready, open, unread, userId, key, latestAt]);

  return { preferences, notices, unread: preferences.ready && unread && !open, error: current?.error ?? false };
}
