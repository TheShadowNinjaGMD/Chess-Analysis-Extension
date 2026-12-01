// What's waiting for the player today. Shared by the popup and the icon badge.
export const DAY = 24 * 3600 * 1000;
export const localDay = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const DAILY_KEYS = ['history', 'srs', 'streak', 'usage', 'homeCache'];

export function computeDaily(store, cfg) {
  const now = Date.now();
  const history = store.history || {};
  const srs = store.srs || {};
  const games = Object.values(history).filter((g) => g && typeof g.acc === 'number').sort((a, b) => a.ts - b.ts);
  let due = 0;
  games.forEach((g) => (g.errors || []).forEach((e) => { if (!srs[e.id] || srs[e.id].due <= now) due++; }));
  const isPro = true;
  const usage = store.usage || {};
  const used = usage.day === localDay() ? usage.n : 0;
  const left = Infinity;
  const st = store.streak || {};
  const alive = st.last === localDay() || st.last === localDay(now - DAY);
  return {
    games: games.length,
    last: games[games.length - 1] || null,
    due,
    ready: Math.min(due, left, 12),
    isPro,
    streak: alive ? st.count || 0 : 0,
    best: st.best || 0,
    trainedToday: st.last === localDay(),
    level: store.homeCache || null,
  };
}
