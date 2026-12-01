// Small window under the toolbar icon: Gambit, today's training, and one click to everything.
import { CONFIG } from './config.js';
import { computeDaily, DAILY_KEYS } from './daily.js';

const $ = (s) => document.querySelector(s);
const hasExt = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = {
  train: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
  game: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/></svg>',
  progress: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19h16M6 15l4-4 3 3 5-6"/><path d="M15 8h3v3"/></svg>',
  start: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
};

function open(path) {
  const url = hasExt ? chrome.runtime.getURL(path) : path;
  if (hasExt && chrome.tabs) chrome.tabs.create({ url });
  else window.open(url, '_blank');
  window.close();
}

async function render() {
  let store = {};
  if (hasExt) { try { store = await chrome.storage.local.get(DAILY_KEYS); } catch (e) { store = {}; } }
  const d = computeDaily(store, CONFIG);
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning!' : hour < 18 ? 'Hi!' : 'Good evening!';

  // What Gambit says, and how he looks
  let mood = 'happy';
  let line;
  if (!d.games) { line = 'Hi, I\'m <b>Gambit</b>! Import your chess.com games and I\'ll show you what to work on.'; }
  else if (d.trainedToday && !d.ready) { mood = 'proud'; line = `Done for today! Your streak: <b>${d.streak} day${d.streak === 1 ? '' : 's'}</b> 🔥`; }
  else if (d.ready) { mood = 'think'; line = `${hello} <b>${plural(d.ready, 'position')}</b> from your games ${d.ready === 1 ? 'is' : 'are'} waiting.${d.streak ? ` Keep your ${d.streak}-day streak!` : ''}`; }
  else if (!d.streak && d.best >= 2) { mood = 'sleepy'; line = `Your ${d.best}-day streak fell asleep… Review a game to wake it up.`; }
  else { line = `${hello} Play a game on chess.com, then click <b>Chess Review</b>.`; }
  $('#pp-gambit').src = `mascot/${mood}.webp`;
  $('#pp-line').innerHTML = line;

  const L = d.level;
  $('#pp-stats').innerHTML = d.games ? `
    <div><span>Level</span><b>${L ? `${L.n} · ${esc(L.name)}` : '–'}</b>${L ? `<i class="bar"><i style="width:${Math.round(L.pct)}%"></i></i>` : ''}</div>
    <div><span>Streak</span><b>${d.streak ? `🔥 ${d.streak}` : '0'}</b><small>best ${d.best}</small></div>
    <div><span>Games</span><b>${d.games}</b><small>reviewed</small></div>` : '';
  $('#pp-stats').hidden = !d.games;

  const last = d.last;
  const btns = [];
  if (!d.games) btns.push(`<button class="big" data-go="progress.html#welcome">${ICON.start}<span><b>Get started</b><small>Import your games in one click</small></span></button>`);
  else if (d.ready) btns.push(`<button class="big" data-go="progress.html#train">${ICON.train}<span><b>Train now</b><small>${plural(d.ready, 'position')} · about ${Math.max(1, Math.round(d.ready * 0.7))} min</small></span></button>`);
  if (last) btns.push(`<button data-go="review.html?h=${encodeURIComponent(last.id)}">${ICON.game}<span><b>My last game</b><small>${last.result === 'win' ? 'Won' : last.result === 'loss' ? 'Lost' : 'Draw'} vs ${esc(last.opp || 'opponent')} · ${last.acc.toFixed(1)}%</small></span></button>`);
  btns.push(`<button data-go="progress.html">${ICON.progress}<span><b>My progress</b><small>Training, Chess DNA, insights</small></span></button>`);
  $('#pp-actions').innerHTML = btns.join('');
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  e.preventDefault();
  open(b.dataset.go);
});
render();
