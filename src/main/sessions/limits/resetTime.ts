const EPOCH = /\|(\d{10})\b/;
const CLOCK = /resets\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;

export function resetTime(text: string | null, now: Date): number | null {
  if (text === null) {
    return null;
  }

  const epoch = EPOCH.exec(text);
  if (epoch) {
    return Number(epoch[1]) * 1000;
  }

  const clock = CLOCK.exec(text);
  if (!clock) {
    return null;
  }

  const hour = Number(clock[1]);
  if (hour < 1 || hour > 12) {
    return null;
  }

  const at = new Date(now);
  at.setHours((hour % 12) + (clock[3].toLowerCase() === 'pm' ? 12 : 0), Number(clock[2]) || 0, 0, 0);
  if (at.getTime() <= now.getTime()) {
    at.setDate(at.getDate() + 1);
  }
  return at.getTime();
}
