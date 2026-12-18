export function calendarDays(today: Date, events: { timestamp?: any }[], oldestLoaded?: number) {
  const days = Array.from({ length: 60 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 59 + index);
    return { date, partial: oldestLoaded != null && date.getTime() < oldestLoaded, count: 0 };
  });
  const byDay = new Map(days.map(day => [day.date.getTime(), day]));
  for (const { timestamp } of events) {
    if (timestamp == null) continue;
    const date = timestamp.toDate?.() ?? new Date(timestamp);
    const day = byDay.get(date.setHours(0, 0, 0, 0));
    if (day) day.count++;
  }
  return days;
}
