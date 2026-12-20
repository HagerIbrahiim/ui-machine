const MINUTE = 60_000;

/**
 * When Claude's usage limit resets, from the message Claude Code gave. Known forms:
 * "...|1766246400" (a Unix time) and "resets 3pm (Africa/Cairo)". Anything else: `fallbackMinutes` from now.
 * A 2-minute margin is added so the first job after the pause does not hit the limit again.
 */
export function resetTime(detail: string, now = new Date(), fallbackMinutes = 30): Date {
  const margin = 2 * MINUTE;
  const fallback = new Date(now.getTime() + fallbackMinutes * MINUTE);
  const ok = (d: Date) => d.getTime() > now.getTime() && d.getTime() - now.getTime() < 8 * 24 * 60 * MINUTE;

  const epoch = /\|(\d{10})\b/.exec(detail);
  if (epoch) {
    const d = new Date(Number(epoch[1]) * 1000 + margin);
    return ok(d) ? d : fallback;
  }

  const m = /resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:\(([^)]+)\))?/i.exec(detail);
  if (m) {
    let hour = Number(m[1]);
    const minute = Number(m[2] ?? 0);
    const ampm = m[3]?.toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) return fallback;
    try {
      const d = nextTimeInZone(now, hour, minute, m[4]?.trim() ?? 'UTC');
      const withMargin = new Date(d.getTime() + margin);
      return ok(withMargin) ? withMargin : fallback;
    } catch {
      return fallback; // unknown time zone
    }
  }
  return fallback;
}

/** The next moment after `now` when the clock in `timeZone` shows hour:minute. */
function nextTimeInZone(now: Date, hour: number, minute: number, timeZone: string): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(now)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<string, number>;
  const localNow = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
  const offset = localNow - Math.floor(now.getTime() / MINUTE) * MINUTE;
  let t = Date.UTC(parts.year!, parts.month! - 1, parts.day!, hour, minute) - offset;
  if (t <= now.getTime()) t += 24 * 60 * MINUTE;
  return new Date(t);
}
