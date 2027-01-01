const OPENS = {
  tokyo: { zone: 'Asia/Tokyo', hour: 9, minute: 0 },
  london: { zone: 'Europe/London', hour: 8, minute: 0 },
  newyork: { zone: 'America/New_York', hour: 9, minute: 30 },
};

function local(ms, zone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms);
  return Object.fromEntries(parts.filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
}

/** Next weekday open strictly after `now`, in ms. Exchange holidays are not modelled. */
export function nextOpen(session, now) {
  const { zone, hour, minute } = OPENS[session];
  const today = local(now, zone);
  for (let add = 0; add < 8; add++) {
    const wall = Date.UTC(today.year, today.month - 1, today.day + add, hour, minute);
    const weekday = new Date(wall).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const l = local(wall, zone);
    const offset = Date.UTC(l.year, l.month - 1, l.day, l.hour, l.minute, l.second) - wall;
    const at = wall - offset;
    if (at > now) return at;
  }
  throw new Error('No open found');
}
