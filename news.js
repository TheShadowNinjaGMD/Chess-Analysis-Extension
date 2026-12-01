// "What's new": a small button with a dot when something new shipped, and a side panel.
// Add an entry at the top of CHANGELOG with each release. Nothing pops up on its own,
// except one small toast the first time a new version is opened.
import { gambit } from './mascot.js';

export const CHANGELOG = [
  {
    version: '2.0.1',
    date: '2026-11-23',
    title: 'Meet Gambit, your chess buddy',
    items: [
      { title: 'Learn your openings in 2 minutes', desc: 'Gambit finds the openings you play, teaches you the main line and the key ideas, then lets you fix your opening mistakes.', view: 'tree' },
      { title: 'Share your game', desc: 'One click makes a beautiful card of your game: your brilliant move, your accuracy and Gambit. Copy it to Reddit, Discord or X.', view: null },
      { title: 'Gambit the knight', desc: 'He reviews your games with you: proud of your brilliant moves, shocked by your blunders, and always there to cheer you up.', view: 'coach' },
      { title: 'A word after every game', desc: 'Gambit sums up your game in one line at the top of the review.', view: null },
      { title: 'Training with Gambit', desc: 'He thinks with you on every position and celebrates when you find the move.', view: 'coach' },
      { title: 'Gambit in your toolbar', desc: 'Click the extension icon: your streak, your level and today\'s training in one click. A small number on the icon tells you when positions are waiting.', view: null },
      { title: 'Ask Gambit', desc: 'Under every move: "Show the threat", "What should I play?" and "Play the best line". Gambit answers and draws on the board.', view: null },
      { title: 'Fix your mistakes right after the review', desc: 'At the end of each review, Gambit offers to replay your mistakes straight away.', view: null },
    ],
  },
  {
    version: '2.0.0',
    date: '2026-11-22',
    title: 'Your personal chess coach',
    items: [
      { title: 'My progress', desc: 'Import your chess.com games and see your level, training focus and progress.', view: 'coach' },
      { title: 'Chess DNA', desc: 'Your playing style and eight skills on a radar, plus the full blunder map.', view: 'dna' },
      { title: 'Train on your own mistakes', desc: 'Replay the positions you got wrong, with spaced repetition and a daily streak.', view: 'coach' },
      { title: 'Scout your next opponent', desc: 'Their openings, their form and how to beat them, before the game.', view: 'scout' },
      { title: 'Trophies and levels', desc: 'Collect 17 trophies as you progress from Pawn to Grandmaster.', view: 'trophies' },
      { title: 'Opening tree', desc: 'Follow your games move by move and see where you win and lose points.', view: 'tree' },
      { title: 'Explore variations', desc: 'Move the pieces on the review board and get Stockfish\'s answer.', view: null },
      { title: 'Your chess.com board', desc: 'The review uses the same board and pieces as your chess.com account.', view: null },
    ],
  },
];
const hasExt = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
const latest = () => CHANGELOG[0].version;
const GIFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3-5-3.5-5-1.2C7 7 9 7 12 7zm0 0c1.5-3 5-3.5 5-1.2C17 7 15 7 12 7z"/></svg>';

async function seen() {
  if (!hasExt) return latest();
  try {
    const all = await chrome.storage.local.get(null);
    if (all.newsSeen) return all.newsSeen;
    // No record yet: someone who used an older version (settings or games saved) gets the news
    const old = Object.keys(all).some((k) => k === 'depth' || k.startsWith('game_') || k === 'boardTheme' || k === 'history');
    return old ? '1.x' : null;
  } catch (e) { return latest(); }
}
function markSeen() { if (hasExt) chrome.storage.local.set({ newsSeen: latest() }).catch(() => {}); }

function panel(onView, button) {
  let p = document.getElementById('news-panel');
  if (p) return p;
  p = document.createElement('aside');
  p.id = 'news-panel';
  p.className = 'news-panel';
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-modal', 'true');
  p.setAttribute('aria-label', "What's new");
  p.setAttribute('aria-hidden', 'true');
  p.inert = true;
  p.innerHTML = `<button class="news-scrim" data-close aria-label="Close What's new"></button>
    <div class="news-sheet"><div class="news-head"><b>${GIFT}What's new</b><button class="news-x" data-close aria-label="Close">×</button></div>
    <div class="news-body"><div class="news-hi">${gambit('happy', 56)}<p>Here are the latest improvements. Pick a feature and jump right in.</p></div>${CHANGELOG.map((r) => `<section>
      <div class="news-ver"><span>Version ${r.version}</span><time>${new Date(r.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</time></div>
      <h3>${r.title}</h3>
      ${r.items.map((it) => `<div class="news-it"><div><b>${it.title}</b><p>${it.desc}</p></div>${it.view ? `<button data-nv="${it.view}">View</button>` : ''}</div>`).join('')}
    </section>`).join('')}
    <p class="news-foot">More improvements are on the way.</p></div></div>`;
  document.body.appendChild(p);
  const close = () => {
    p.classList.remove('open');
    p.setAttribute('aria-hidden', 'true');
    p.inert = true;
    button.focus();
  };
  p.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { close(); return; }
    const b = e.target.closest('[data-nv]');
    if (!b) return;
    close();
    onView(b.dataset.nv);
  });
  document.addEventListener('keydown', (e) => {
    if (!p.classList.contains('open')) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const focusable = [...p.querySelectorAll('.news-sheet button:not([disabled]), .news-sheet a[href], .news-sheet input:not([disabled]), .news-sheet select:not([disabled]), .news-sheet textarea:not([disabled]), .news-sheet [tabindex]:not([tabindex="-1"])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  return p;
}

// button: the header button; onView(view): how to open a section of "My progress"
export async function initNews(button, onView) {
  if (!button) return;
  button.innerHTML = GIFT + '<span>What\'s new</span>';
  const s = await seen();
  if (s !== latest()) button.classList.add('has-news');
  button.onclick = () => {
    const p = panel(onView, button);
    p.classList.add('open');
    p.setAttribute('aria-hidden', 'false');
    p.inert = false;
    p.querySelector('.news-x').focus();
    button.classList.remove('has-news');
    markSeen();
  };
  // First time this version is opened: one small toast, then never again
  if (s && s !== latest()) {
    const t = document.createElement('div');
    t.className = 'news-toast';
    t.innerHTML = `${gambit('happy', 40)}<span>New in ${latest()}: <b>${CHANGELOG[0].title}</b></span><button>See what's new</button><button class="news-x" aria-label="Dismiss">×</button>`;
    document.body.appendChild(t);
    t.querySelector('button').onclick = () => { t.remove(); button.click(); };
    t.querySelector('.news-x').onclick = () => { t.remove(); markSeen(); button.classList.remove('has-news'); };
    setTimeout(() => t.classList.add('out'), 12000);
    setTimeout(() => t.remove(), 12600);
  } else if (!s) {
    markSeen();   // fresh install: nothing to announce yet
    button.classList.remove('has-news');
  }
}
