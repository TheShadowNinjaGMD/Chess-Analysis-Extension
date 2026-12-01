// Ouvre la page de bilan et lui transmet la partie via chrome.storage.local.
import { CONFIG } from './config.js';
import { computeDaily, DAILY_KEYS } from './daily.js';
const WEEK = 7 * 24 * 3600 * 1000;

async function cleanup() {
  const all = await chrome.storage.local.get(null);
  const old = Object.keys(all).filter(
    (k) => k.startsWith('game_') && (!all[k].ts || Date.now() - all[k].ts > WEEK)
  );
  if (old.length) await chrome.storage.local.remove(old);
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'open-review') return;
  const p = msg.payload || {};
  const key = 'game_' + p.id;
  chrome.storage.local
    .set({ [key]: { ...p, ts: Date.now() } })
    .then(() => {
      const opts = { url: chrome.runtime.getURL('review.html?g=' + encodeURIComponent(p.id)) };
      if (sender.tab) opts.index = sender.tab.index + 1;
      return chrome.tabs.create(opts);
    })
    .then(cleanup)
    .catch((e) => console.error(e));
});

/* ---------- Badge on the icon: positions waiting today (nothing pops up) ---------- */
async function updateBadge() {
  try {
    const d = computeDaily(await chrome.storage.local.get(DAILY_KEYS), CONFIG);
    await chrome.action.setBadgeText({ text: d.ready ? String(d.ready) : '' });
    await chrome.action.setBadgeBackgroundColor({ color: '#EDBE4E' });
    if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: '#14203A' });
  } catch (e) { /* badge is optional */ }
}
chrome.runtime.onStartup.addListener(updateBadge);
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && DAILY_KEYS.some((k) => k in ch)) updateBadge();
});
chrome.runtime.onInstalled.addListener((d) => {
  updateBadge();
  // First install: Gambit welcomes the player
  if (d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('progress.html#welcome') });
});
updateBadge();

/* ---------- Pré-analyse en arrière-plan ---------- */
let creating = null;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creating) {
    creating = chrome.offscreen
      .createDocument({ url: 'offscreen.html', reasons: ['WORKERS'], justification: 'Stockfish analysis in the background' })
      .finally(() => { creating = null; });
  }
  await creating;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg) return;
  if (msg.type === 'pre') {
    (async () => {
      await ensureOffscreen();
      const { depth } = await chrome.storage.local.get('depth');
      await chrome.runtime.sendMessage({ type: 'pre-run', pgn: msg.pgn, depth: depth || 14 });
    })().catch((e) => console.warn('pre-analyse', e));
  } else if (msg.type === 'pre-result') {
    chrome.storage.session.set({ [msg.key]: msg.ev }).catch(() => {});
  }
});
