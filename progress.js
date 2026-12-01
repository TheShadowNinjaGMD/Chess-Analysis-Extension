// "My progress": a coach built from the games you reviewed.
// It finds the mistakes you repeat, turns them into a training plan, and makes you
// replay your own mistakes with spaced repetition. Everything stays on this computer.
import { Chess } from './lib/chess.js';
import { EnginePool, linesToEval } from './core.js';
import { CONFIG } from './config.js';
import { loadPro, isPro, openPaywall, lockSection, onProChange, proTag, hasLicense, trialActive, trialDaysLeft, previewFree, nudge } from './pro.js';
import { initNews } from './news.js';
import { gambit } from './mascot.js';
import { ideasFor } from './opening-ideas.js';

const $ = (s) => document.querySelector(s);
const hasExt = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const accColor = (a) => (a >= 85 ? '#81b64c' : a >= 70 ? '#f7c631' : a >= 55 ? '#ffa459' : '#fa412d');
const side = (c) => `<i class="side ${c}"></i>`;
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const RES = { win: 'Won', loss: 'Lost', draw: 'Draw', '?': '–' };
const CLS = { mistake: ['Mistake', '#ffa459'], blunder: ['Blunder', '#fa412d'], miss: ['Miss', '#ff7769'] };
const DAY = 24 * 3600 * 1000;
const BOX_DAYS = [0, 1, 3, 7, 16, 35];
const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');

/* What each pattern means, and one rule to apply at the board. */
const MOTIFS = {
  hanging: { title: 'You leave pieces hanging', tip: 'Before you let go of a piece, ask one question: <b>what can my opponent take now?</b> Look at every capture they have after your move.' },
  missed_win: { title: 'You miss free material', tip: 'After each of your opponent\'s moves, look for what they left undefended. Check <b>checks, captures, threats</b>, in that order.' },
  unpunished: { title: 'You don\'t punish your opponent\'s mistakes', tip: 'When your opponent plays a surprising move, <b>slow down</b>. Ask what it gave up: a piece, a square, their king\'s safety.' },
  mate_allowed: { title: 'You walk into mating attacks', tip: 'Before every move, list your opponent\'s <b>checks</b> after it. If one of them leads somewhere, defend first.' },
  mate_missed: { title: 'You miss checkmates', tip: 'When you have checks, <b>calculate every one of them to the end</b> before choosing a quiet move.' },
  check: { title: 'You allow strong checks', tip: 'Keep your king covered and watch the open diagonals and files towards it. A check that forks or wins time is the most common tactic.' },
  opening: { title: 'You lose points in the opening', tip: 'Develop knights and bishops first, castle early, and <b>don\'t move the same piece twice</b> without a reason.' },
  endgame: { title: 'You lose points in the endgame', tip: 'In the endgame the king is a fighting piece: <b>bring it to the centre</b>, and push passed pawns.' },
  positional: { title: 'Quiet moves that lose ground', tip: 'With no tactic around, find your <b>worst-placed piece</b> and improve it. Avoid pawn moves that create holes.' },
  rushed: { title: 'You blunder when you play fast', tip: 'Spend your time on the moves that matter: <b>captures, checks, and moments when the position changes</b>. Play quick moves only when nothing is attacked.' },
  threw: { title: 'You let winning positions slip', tip: 'When you are winning, <b>trade pieces</b> and take away your opponent\'s counterplay before going for more.' },
};

let all = [];
let srs = {};

function tcKind(tc) {
  tc = String(tc || '');
  if (tc.includes('/')) return 'daily';
  const m = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return '';
  const est = +m[1] + 40 * +(m[2] || 0);
  return est < 180 ? 'bullet' : est < 600 ? 'blitz' : 'rapid';
}
function openReview(id) {
  const url = (hasExt ? chrome.runtime.getURL('review.html') : 'review.html') + '?h=' + encodeURIComponent(id);
  window.open(url, '_blank');
}
function selection() {
  const tc = $('#tc').value;
  const list = all.filter((g) => !tc || tcKind(g.tc) === tc);
  const n = +$('#range').value;
  return { recent: n ? list.slice(-n) : list, before: n ? list.slice(Math.max(0, list.length - 2 * n), Math.max(0, list.length - n)) : [] };
}
function errorsOf(games) {
  const out = [];
  games.forEach((g) => (g.errors || []).forEach((e) => out.push({ ...e, game: g })));
  return out;
}
const isDue = (e) => !srs[e.id] || srs[e.id].due <= Date.now();
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------------- Training plan ---------------- */
function buildPlan(games) {
  const errs = errorsOf(games);
  const by = {};
  const add = (key, e, g) => {
    if (!by[key]) by[key] = { key, weight: 0, errs: [], games: new Set() };
    if (e) { by[key].errs.push(e); by[key].weight += Math.max(10, e.loss); }
    else by[key].weight += 25;
    by[key].games.add(g.id);
  };
  errs.forEach((e) => {
    add(e.motif || 'positional', e, e.game);
    if (e.rushed) add('rushed', e, e.game);
  });
  games.forEach((g) => { if (g.threw) add('threw', null, g); });
  return Object.values(by).filter((p) => p.games.size >= 2 || p.errs.length >= 2).sort((a, b) => b.weight - a.weight);
}

function renderPlan(games) {
  const plan = buildPlan(games).slice(0, 3);
  const nGames = games.length;
  $('#basis').textContent = `Based on your last ${plural(nGames, 'reviewed game')}.${games.some((g) => !g.errors) ? ' Games reviewed before this update are only counted in the numbers.' : ''}`;
  if (!plan.length) {
    $('#plan').innerHTML = `<div class="plan-empty"><h2>No pattern yet</h2><p>Review a few more games: as soon as a mistake comes back twice, it shows up here with a way to fix it.</p></div>`;
    return;
  }
  $('#plan').innerHTML = plan.map((p, k) => {
    const m = MOTIFS[p.key];
    const ex = p.errs[p.errs.length - 1];
    const evidence = p.key === 'threw'
      ? `In ${plural(p.games.size, 'game')}, you had a winning position and didn't win.`
      : `${plural(p.errs.length, 'time')}, in ${p.games.size} of your last ${plural(nGames, 'game')}.`;
    const example = ex ? `<div class="ex">For example, against ${esc(ex.game.opp || 'your opponent')}: move ${ex.no}, you played <b>${esc(ex.played)}</b>${ex.bestSan ? `, ${esc(ex.bestSan)} was ${ex.cls === 'miss' ? 'winning' : 'better'}` : ''}.</div>` : '';
    const btn = p.errs.length
      ? `<button class="primary" data-train="${p.key}">Train on these ${plural(p.errs.length, 'position')}</button>`
      : `<button data-games="${p.key}">See these games</button>`;
    return `<article class="plan-card${k === 0 ? ' first' : ''}">
      <div class="pc-n">${k + 1}</div>
      <div class="pc-b">
        <h2>${m.title}${k >= CONFIG.FREE_PLAN_ITEMS ? ' ' + proTag : ''}</h2>
        <p class="ev">${evidence}</p>
        <p class="tipline">${m.tip}</p>
        ${example}
        <div class="pc-a">${btn}</div>
      </div></article>`;
  }).join('');
  $('#plan').querySelectorAll('.plan-card').forEach((el, k) => { if (k >= CONFIG.FREE_PLAN_ITEMS) lockSection(el, 'plan', `Weakness #${k + 1} is waiting`); });
  $('#plan').querySelectorAll('[data-train]').forEach((b) => {
    b.onclick = () => {
      const key = b.dataset.train;
      const p = plan.find((x) => x.key === key);
      startTraining([...p.errs].sort((x, y) => y.loss - x.loss).slice(0, 15), MOTIFS[key].title);
    };
  });
  $('#plan').querySelectorAll('[data-games]').forEach((b) => {
    b.onclick = () => setView('games');
  });
}

function renderToday(games) {
  const errs = errorsOf(games);
  const due = errs.filter(isDue);
  const failed = due.filter((e) => srs[e.id]);
  const fresh = due.filter((e) => !srs[e.id]).sort((a, b) => b.loss - a.loss);
  const deck = [...failed, ...fresh].slice(0, 12);
  const learned = errs.filter((e) => srs[e.id] && srs[e.id].box >= 3).length;
  const st = streakNow();
  const streakHtml = `<div class="streak${st ? ' on' : ''}">${FLAME}<b>${st}</b><span>${st === 1 ? 'day' : 'days'} in a row${streak.best > st ? ` · best ${streak.best}` : ''}</span></div>`;
  if (!errs.length) { $('#today').innerHTML = `<div class="today-h"><h3>Today's training</h3>${streakHtml}</div><p class="mut">Your mistakes will appear here as positions to replay.</p>`; return; }
  const left = freeLeft();
  const n = Math.min(deck.length, left);
  $('#today').innerHTML = `<div class="today-h"><h3>Today's training</h3>${streakHtml}</div>
    ${deck.length && n > 0 ? `<div class="big">${n}</div><p class="mut">${plural(n, 'position')} from your own games. Find the move you missed.</p>
    <button class="primary" id="go-today">Start training</button>`
      : deck.length ? `<div class="big done">✓</div><p class="mut">All ${plural(deck.length, 'position')} are ready to train.</p><button class="primary" id="go-today">Start training</button>`
        : `<div class="big done">✓</div><p class="mut">All done for today. The positions you got right come back in a few days.</p>`}
    <div class="learned"><div class="bar"><i style="width:${Math.round((learned / errs.length) * 100)}%"></i></div><span>${learned} of ${plural(errs.length, 'mistake')} mastered</span></div>`;
  const go = $('#go-today');
  if (go) go.onclick = () => startTraining(deck, 'Today\'s training');
}

function renderRepeats(games) {
  const groups = new Map();
  errorsOf(games).forEach((e) => {
    const k = epd(e.fen);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  });
  const reps = [...groups.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length).slice(0, 4);
  if (!reps.length) {
    $('#repeats').innerHTML = '<h3>Same mistake, again</h3><p class="mut">When you go wrong twice in the same position (often in the opening), it will show up here.</p>';
    return;
  }
  $('#repeats').innerHTML = '<h3>Same mistake, again</h3>' + reps.map((g, k) => {
    const e = g[g.length - 1];
    const white = e.fen.split(' ')[1] === 'w';
    return `<button class="rep" data-rep="${k}"><span class="rep-n">${g.length}×</span><span class="rep-t">Move ${e.no} as ${white ? 'White' : 'Black'}: you played <b>${esc(e.played)}</b>${e.bestSan ? `, the move is <b>${esc(e.bestSan)}</b>` : ''}</span></button>`;
  }).join('');
  $('#repeats').querySelectorAll('[data-rep]').forEach((b) => { b.onclick = () => startTraining([reps[+b.dataset.rep][0]], 'Same mistake, again'); });
}

/* ---------------- Trainer ---------------- */
let tr = null;
let engine = null;
let engQ = Promise.resolve();
function quickEval(fen, depth) {
  if (!engine) engine = new EnginePool(1, 16);
  const p = engQ.then(async () => {
    let ev = null;
    await engine.run([0], async (eng) => { ev = linesToEval(await eng.analyse(fen, depth, 1), fen.split(' ')[1]); }, () => true);
    return ev;
  });
  engQ = p.catch(() => null);
  return p;
}

function startTraining(deck, title) {
  if (!deck.length) return;
  const left = freeLeft();
  if (left <= 0) { openPaywall('training'); return; }
  if (deck.length > left) deck = deck.slice(0, left);
  tr = { deck, title, results: [], k: 0, firstTry: 0, state: 'ask', sel: null, fen: null, last: null, mark: null, tries: 0, busy: false };
  $('#main-view').hidden = true;
  $('#trainer').hidden = false;
  window.scrollTo(0, 0);
  showCard();
}
function stopTraining() {
  tr = null;
  $('#trainer').hidden = true;
  $('#main-view').hidden = false;
  render();
}

function showCard() {
  const e = tr.deck[tr.k];
  tr.fen = e.fen; tr.last = null; tr.mark = null; tr.sel = null; tr.state = 'ask'; tr.tries = 0;
  tr.white = e.fen.split(' ')[1] === 'w';
  drawBoard();
  drawPanel();
}

// One short rule per pattern, shown after each position
const SHORT = {
  hanging: 'Before you move, ask: what can they take?',
  missed_win: 'Look for what they left undefended.',
  unpunished: 'A strange move from them? Look for the win.',
  mate_allowed: 'Check their checks first.',
  mate_missed: 'Calculate every check to the end.',
  check: 'Keep your king covered.',
  opening: 'Develop, castle, don\'t move a piece twice.',
  endgame: 'Activate your king, push your passed pawns.',
  positional: 'Improve your worst-placed piece.',
};
const TI = {
  hint: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
  show: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l9 7-9 7zM18 5v14"/></svg>',
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  no: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};
function drawDots() {
  const n = tr.deck.length;
  const k = Math.min(tr.k, n);
  const ok = tr.results.filter(Boolean).length;
  $('#tr-dots').innerHTML = `<div class="trp"><i style="width:${(k / n) * 100}%"></i></div><span>${k < n ? `${k + 1} / ${n}` : `${n} / ${n}`}</span>${ok ? `<em>✓ ${ok}</em>` : ''}`;
}
function drawPanel(msg, kind) {
  const e = tr.deck[tr.k];
  const n = tr.deck.length;
  drawDots();
  const [label, color] = CLS[e.cls] || ['Mistake', '#ffa459'];
  const sym = { blunder: '??', mistake: '?', miss: '×' }[e.cls] || '?';
  const turn = tr.white ? 'w' : 'b';
  const fb = msg ? `<div class="fb ${kind || ''}">${kind === 'good' ? TI.ok : kind === 'bad' ? TI.no : ''}<span>${msg}</span></div>` : '';
  if (tr.state === 'ask') {
    const mood = kind === 'bad' ? 'encourage' : kind === 'hint' ? 'think' : msg ? 'think' : 'normal';
    $('#tr-body').innerHTML = `
      <div class="pz-stage">${gambit(mood, 132, 'pz-g')}<div class="pz-say ${kind || ''}"><b>${tr.white ? 'White' : 'Black'} to move</b><p>${msg || 'Find the move you missed in this game.'}</p></div></div>
      <div class="pz-meta"><span class="pz-played" style="--c:${color}" title="${label}">You played <b>${esc(e.played)}</b><em>${sym}</em></span>
        <a href="#" class="pz-game" data-open="${esc(e.game.id)}" title="Open this game">vs ${esc(e.game.opp || 'opponent')} · move ${e.no}${TI.link}</a></div>
      <div class="pz-act"><button data-a="hint">${TI.hint}<span>Hint</span></button><button data-a="show">${TI.show}<span>Solution</span></button><button data-a="skip">${TI.skip}<span>Skip</span></button></div>`;
  } else {
    $('#tr-body').innerHTML = `
      <div class="pz-stage">${gambit(kind === 'good' ? 'proud' : 'encourage', 132, 'pz-g')}<div class="pz-say ${kind === 'good' ? 'good' : ''}"><b>${kind === 'good' ? 'Correct!' : 'Here it is'}</b><p>${msg}</p></div></div>
      <div class="pz-tip"><span>Remember</span>${SHORT[e.motif] || SHORT.positional}</div>
      <button class="primary pz-next" data-a="next">${tr.k + 1 < n ? 'Next position' : 'See my result'}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`;
  }
}

function finish() {
  const n = tr.deck.length;
  tr.k = n;
  drawDots();
  const r = tr.firstTry / n;
  const C = 2 * Math.PI * 34;
  $('#tr-body').innerHTML = `
    <div class="pz-end">
      <div class="pz-ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" class="bg"/><circle cx="40" cy="40" r="34" class="fg" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - r)}"/></svg><b>${tr.firstTry}<small>/${n}</small></b></div>
      ${gambit(tr.firstTry === n ? 'proud' : r >= 0.5 ? 'happy' : 'encourage', 88, 'pz-end-g')}
      <h2>${tr.firstTry === n ? 'Perfect!' : r >= 0.5 ? 'Good session' : 'Keep going'}</h2>
      <p>Missed positions come back tomorrow.</p>
    </div>
    <button class="${!isPro() && freeLeft() <= 0 ? '' : 'primary '}pz-next" data-a="back">Back to training</button>`;
}

async function grade(ok) {
  const e = tr.deck[tr.k];
  useOne();
  bumpStreak();
  const cur = srs[e.id] || { box: 0, due: 0 };
  const box = ok ? Math.min(BOX_DAYS.length - 1, (srs[e.id] ? cur.box : 0) + 1) : 0;
  srs[e.id] = { box, due: ok ? Date.now() + BOX_DAYS[box] * DAY : Date.now() + 20 * 3600 * 1000 };
  if (hasExt) { try { await chrome.storage.local.set({ srs }); } catch (x) { /* storage unavailable */ } }
}

async function tryMove(from, to) {
  if (tr.mode === 'lesson') return lessonMove(from, to);
  const e = tr.deck[tr.k];
  const c = new Chess(e.fen);
  let m;
  try { m = c.move({ from, to, promotion: 'q' }); } catch (x) { m = null; }
  tr.sel = null;
  if (!m) { drawBoard(); return; }
  const uci = m.from + m.to + (m.promotion || '');
  const show = (mark) => { tr.fen = c.fen(); tr.last = m; tr.mark = mark; drawBoard(); };
  const reset = () => setTimeout(() => { if (tr && tr.deck[tr.k] === e && tr.state === 'ask') { tr.fen = e.fen; tr.last = null; tr.mark = null; drawBoard(); } }, 900);
  const solved = (msg) => {
    if (tr.tries === 0) tr.firstTry++;
    tr.results[tr.k] = tr.tries === 0;
    grade(tr.tries === 0);
    tr.state = 'done';
    drawPanel(msg, 'good');
  };
  if (uci === e.best) { show('good'); return solved(`<b>${esc(m.san)}</b> is the move.`); }
  if (m.san === e.played) { show('bad'); reset(); tr.tries++; return drawPanel('That\'s your game move. Try another.', 'bad'); }
  show(null);
  tr.busy = true;
  drawPanel('Checking…');
  const ev = await quickEval(c.fen(), 12);
  if (!tr || tr.deck[tr.k] !== e) return;
  tr.busy = false;
  const win = ev ? (tr.white ? ev.win : 100 - ev.win) : 0;
  if (e.wb - win <= 4) { show('good'); return solved(`<b>${esc(m.san)}</b> works too.${e.bestSan ? ` Best was <b>${esc(e.bestSan)}</b>.` : ''}`); }
  show('bad'); reset();
  tr.tries++;
  drawPanel(`Not <b>${esc(m.san)}</b>. ${tr.tries >= 2 ? 'Try the hint.' : 'Try again.'}`, 'bad');
}

$('#tr-body').addEventListener('click', (ev) => {
  const op = ev.target.closest('[data-open]');
  if (op) { ev.preventDefault(); openReview(op.dataset.open); return; }
  const b = ev.target.closest('[data-a]');
  if (!b || !tr || tr.busy) return;
  if (tr.mode === 'lesson') { lessonAction(b.dataset.a); return; }
  const e = tr.deck[tr.k];
  const a = b.dataset.a;
  if (a === 'hint') { tr.sel = e.best.slice(0, 2); tr.tries++; drawBoard(); drawPanel('Move the highlighted piece.', 'hint'); }
  else if (a === 'show' || a === 'skip') {
    const c = new Chess(e.fen);
    const m = c.move({ from: e.best.slice(0, 2), to: e.best.slice(2, 4), promotion: e.best[4] });
    tr.fen = c.fen(); tr.last = m; tr.mark = 'good'; tr.sel = null; tr.state = 'done';
    grade(false);
    drawBoard();
    tr.results[tr.k] = false;
    drawPanel(`The move was <b>${esc(m.san)}</b>. It comes back tomorrow.`, '');
  } else if (a === 'next') { if (tr.k + 1 < tr.deck.length) { tr.k++; showCard(); } else finish(); }
  else if (a === 'back') stopTraining();
});
$('#tr-back').onclick = stopTraining;

/* Board (click or drag) */
function sqXY(sq) {
  const f = sq.charCodeAt(0) - 97;
  const r = +sq[1];
  return tr.white ? [f, 8 - r] : [7 - f, r - 1];
}
function drawBoard() {
  const c = new Chess(tr.fen);
  const targets = tr.sel ? c.moves({ square: tr.sel, verbose: true }).map((m) => m.to) : [];
  const col = tr.mark === 'good' ? '#81b64c' : tr.mark === 'bad' ? '#fa412d' : '#9DB0C9';
  let h = '';
  for (let dr = 0; dr < 8; dr++) {
    for (let dc = 0; dc < 8; dc++) {
      const f = tr.white ? dc : 7 - dc;
      const r = tr.white ? 8 - dr : dr + 1;
      const sq = 'abcdefgh'[f] + r;
      const p = c.get(sq);
      h += `<div class="sq ${(f + r) % 2 ? 'd' : 'l'}" data-sq="${sq}">`;
      if (tr.last && (tr.last.from === sq || tr.last.to === sq)) h += `<div class="hl" style="background:${col}"></div>`;
      if (sq === tr.sel) h += '<div class="selhl"></div>';
      if (dc === 0) h += `<span class="co r">${r}</span>`;
      if (dr === 7) h += `<span class="co f">${'abcdefgh'[f]}</span>`;
      if (p) h += `<div class="pc ${p.color}${p.type}"></div>`;
      if (targets.includes(sq)) h += `<div class="${p ? 'tgt cap' : 'tgt'}"></div>`;
      h += '</div>';
    }
  }
  $('#tboard').innerHTML = h;
  $('#tboard').classList.toggle('playable', tr.state === 'ask' && !tr.busy);
}
const canPlay = () => tr && tr.state === 'ask' && !tr.busy;
const legal = (from) => { try { return new Chess(tr.fen).moves({ square: from, verbose: true }).map((m) => m.to); } catch (x) { return []; } };
const sqAt = (x, y) => { const el = document.elementFromPoint(x, y); const s = el && el.closest('#tboard .sq'); return s ? s.dataset.sq : null; };
let drag = null;
$('#tboard').addEventListener('pointerdown', (e) => {
  if (!canPlay() || e.button !== 0) return;
  const el = e.target.closest('.sq');
  if (!el) return;
  const sq = el.dataset.sq;
  if (tr.sel && tr.sel !== sq && legal(tr.sel).includes(sq)) { tryMove(tr.sel, sq); return; }
  const c = new Chess(tr.fen);
  const p = c.get(sq);
  if (!p || p.color !== c.turn()) { if (tr.sel) { tr.sel = null; drawBoard(); } return; }
  const again = tr.sel === sq;
  tr.sel = sq;
  drawBoard();
  const pcEl = document.querySelector(`#tboard [data-sq="${sq}"] .pc`);
  const size = pcEl.parentElement.getBoundingClientRect().width;
  const ghost = document.createElement('div');
  ghost.className = `pc ${p.color}${p.type} ghost`;
  ghost.style.width = ghost.style.height = size + 'px';
  ghost.style.transform = `translate(${e.clientX - size / 2}px, ${e.clientY - size / 2}px)`;
  document.body.appendChild(ghost);
  pcEl.classList.add('lifted');
  drag = { from: sq, ghost, size, again, moved: false, x0: e.clientX, y0: e.clientY };
  $('#tboard').setPointerCapture(e.pointerId);
  e.preventDefault();
});
$('#tboard').addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) > 4) drag.moved = true;
  drag.ghost.style.transform = `translate(${e.clientX - drag.size / 2}px, ${e.clientY - drag.size / 2}px)`;
});
const endDrag = (e, cancel) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  d.ghost.remove();
  const to = cancel ? null : sqAt(e.clientX, e.clientY);
  if (to && to !== d.from && legal(d.from).includes(to)) { tryMove(d.from, to); return; }
  if (!d.moved && d.again) tr.sel = null;
  drawBoard();
};
$('#tboard').addEventListener('pointerup', (e) => endDrag(e, false));
$('#tboard').addEventListener('pointercancel', (e) => endDrag(e, true));

/* Same board and pieces as on chess.com (saved by the review page) */
async function applyTheme() {
  if (!hasExt) return;
  let t = null;
  try { t = (await chrome.storage.local.get('boardTheme')).boardTheme; } catch (x) { t = null; }
  if (!t) return;
  const HOST = /^https:\/\/([a-z0-9-]+\.)*(chess\.com|chesscomfiles\.com)\//;
  const ok = (c) => typeof c === 'string' && /^rgba?\([\d\s.,]+\)$|^#[0-9a-f]{3,8}$/i.test(c);
  const css = [];
  if (ok(t.light) && ok(t.dark)) css.push(`:root{--light:${t.light};--dark:${t.dark}}`);
  if (typeof t.board === 'string' && HOST.test(t.board)) { themed = true; css.push(`.board-box.themed .board{background:url("${encodeURI(t.board)}") center/100% 100%}`); $('#tbox').classList.add('themed'); }
  if (typeof t.pieces === 'string' && HOST.test(t.pieces) && t.pieces.includes('{p}')) for (const c of 'wb') for (const p of 'pnbrqk') css.push(`.pc.${c}${p}{background-image:url("${encodeURI(t.pieces.replace('{p}', c + p))}")}`);
  const st = document.createElement('style');
  st.textContent = css.join('\n');
  document.head.appendChild(st);
}

/* ---------------- Insights ---------------- */
const pct = (x) => (x == null ? '–' : Math.round(x) + '%');
function scoreOf(list) {
  if (!list.length) return null;
  const w = list.filter((x) => x.result === 'win').length;
  const d = list.filter((x) => x.result === 'draw').length;
  return ((w + d / 2) / list.length) * 100;
}
// When the game was played (local time), or null when we don't know the hour.
function when(g) {
  if (g.hasTime) return g.ts;
  if (g.savedAt && Math.abs(g.savedAt - g.ts) < 36 * 3600 * 1000) return g.savedAt;
  return null;
}
function endKind(g) {
  const t = String(g.termination || ((g.pgn || '').match(/\[Termination "([^"]*)"\]/) || [])[1] || '').toLowerCase();
  if (!t) return null;
  if (t.includes('checkmate')) return 'Checkmate';
  if (t.includes('resign')) return 'Resignation';
  if (t.includes('time')) return 'On time';
  if (t.includes('abandon')) return 'Abandoned';
  if (/repetition|agreement|stalemate|insufficient|50/.test(t)) return 'Draw';
  return 'Other';
}
const wdl = (list) => ({ w: list.filter((x) => x.result === 'win').length, d: list.filter((x) => x.result === 'draw').length, l: list.filter((x) => x.result === 'loss').length });
const tipFor = (list, extra) => {
  const r = wdl(list);
  const acc = avg(list.map((x) => x.acc));
  return `${plural(list.length, 'game')} · ${r.w} won · ${r.d} drawn · ${r.l} lost${acc != null ? ` · accuracy ${acc.toFixed(1)}` : ''}${extra ? ' · ' + extra : ''}`;
};

/* Rows of "score" bars. The best group (enough games) is drawn in gold, the others in grey. */
function scoreRows(groups, min = 3) {
  const rows = groups.map((g) => ({ ...g, s: scoreOf(g.list), n: g.list.length }));
  const ok = rows.filter((r) => r.n >= min && r.s != null);
  const best = ok.length >= 2 ? ok.reduce((a, b) => (b.s > a.s ? b : a)) : null;
  if (!rows.some((r) => r.n)) return '<p class="mut small">Not enough games yet.</p>';
  return rows.map((r) => {
    const few = r.n < min;
    return `<div class="srow${r === best ? ' best' : ''}${few ? ' few' : ''}" data-tip="${esc(r.n ? tipFor(r.list) : 'No games')}">
      <span class="sl">${r.label}<small>${r.sub ? r.sub + ' · ' : ''}${plural(r.n, 'game')}</small></span>
      <span class="sb"><i style="width:${r.s == null ? 0 : r.s}%"></i></span>
      <b>${r.n ? pct(r.s) : '–'}</b></div>`;
  }).join('');
}

const TOD = [['Night', '0:00–6:00', 0, 6], ['Morning', '6:00–12:00', 6, 12], ['Afternoon', '12:00–18:00', 12, 18], ['Evening', '18:00–24:00', 18, 24]];
const DOW = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const OPP = [['Much weaker', '150+ below you', -Infinity, -150], ['Weaker', '50–150 below', -150, -50], ['Similar', 'within 50', -50, 50], ['Stronger', '50–150 above', 50, 150], ['Much stronger', '150+ above you', 150, Infinity]];

function sessions(games) {
  const timed = games.filter((g) => when(g) != null).sort((a, b) => when(a) - when(b));
  const out = { afterWin: [], afterLoss: [], afterDraw: [], first: [], late: [] };
  let idx = 0;
  timed.forEach((g, k) => {
    const prev = timed[k - 1];
    const same = prev && when(g) - when(prev) < 45 * 60 * 1000;
    idx = same ? idx + 1 : 0;
    if (same) {
      if (prev.result === 'win') out.afterWin.push(g);
      else if (prev.result === 'loss') out.afterLoss.push(g);
      else if (prev.result === 'draw') out.afterDraw.push(g);
    }
    if (idx === 0) out.first.push(g);
    if (idx >= 3) out.late.push(g);
  });
  return out;
}

function openingGroups(games, color) {
  const map = new Map();
  games.filter((g) => g.me === color && g.opening).forEach((g) => {
    const fam = g.opening.split(':')[0].trim();
    if (!map.has(fam)) map.set(fam, []);
    map.get(fam).push(g);
  });
  return [...map.entries()].map(([name, list]) => ({ name, list, s: scoreOf(list), acc: avg(list.map((x) => x.phases && x.phases.o).filter((v) => v != null)) }))
    .sort((a, b) => b.list.length - a.list.length);
}
function renderRepertoire(el, games, color) {
  const rows = openingGroups(games, color).slice(0, 8);
  const ok = rows.filter((r) => r.list.length >= 3);
  const best = ok.length >= 2 ? ok.reduce((a, b) => (b.s > a.s ? b : a)) : null;
  const worstAny = ok.length >= 2 ? ok.reduce((a, b) => (b.s < a.s ? b : a)) : null;
  const worst = worstAny && worstAny.s < 45 ? worstAny : null;   // only flag openings that really lose points
  el.innerHTML = `<h3>${side(color)} As ${color === 'w' ? 'White' : 'Black'}</h3>` + (rows.length ? rows.map((r) => {
    const x = wdl(r.list);
    const tag = r === best ? '<em class="tag good">Your best</em>' : r === worst && worst !== best ? '<em class="tag bad">Hurts you</em>' : '';
    return `<div class="op-row${r.list.length < 3 ? ' few' : ''}" data-tip="${esc(tipFor(r.list, r.acc != null ? 'opening accuracy ' + r.acc.toFixed(1) : ''))}">
      <div class="op-t"><span class="op-n">${esc(r.name)}</span>${tag}</div>
      <div class="op-m"><span class="wdl"><i class="w" style="flex:${x.w}"></i><i class="d" style="flex:${x.d}"></i><i class="l" style="flex:${x.l}"></i></span><b>${pct(r.s)}</b><small>${plural(r.list.length, 'game')}</small></div></div>`;
  }).join('') : '<p class="mut small">No games with this color yet.</p>');
}

/* Auto-generated findings: the strongest differences in your games, in plain words. */
function findings(games) {
  const out = [];
  const all = scoreOf(games);
  const push = (weight, big, text, sub) => out.push({ weight, big, text, sub });
  const cmp = (a, b, min) => a.list.length >= min && b.list.length >= min ? scoreOf(a.list) - scoreOf(b.list) : 0;

  const AT = { Night: 'at night', Morning: 'in the morning', Afternoon: 'in the afternoon', Evening: 'in the evening' };
  const tod = TOD.map(([label, , h0, h1]) => ({ label: AT[label], list: games.filter((g) => { const t = when(g); if (t == null) return false; const h = new Date(t).getHours(); return h >= h0 && h < h1; }) })).filter((x) => x.list.length >= 4);
  if (tod.length >= 2) {
    const hi = tod.reduce((a, b) => (scoreOf(b.list) > scoreOf(a.list) ? b : a));
    const lo = tod.reduce((a, b) => (scoreOf(b.list) < scoreOf(a.list) ? b : a));
    const d = cmp(hi, lo, 4);
    if (d >= 15) push(d * Math.sqrt(Math.min(hi.list.length, lo.list.length)), pct(scoreOf(hi.list)), `You play best <b>${hi.label}</b> and worst <b>${lo.label}</b> (${pct(scoreOf(lo.list))}).`, `${hi.list.length} and ${lo.list.length} games`);
  }
  const s = sessions(games);
  if (s.afterLoss.length >= 4 && all != null) {
    const d = all - scoreOf(s.afterLoss);
    if (d >= 10) push(d * Math.sqrt(s.afterLoss.length), pct(scoreOf(s.afterLoss)), `Right after a loss, your score drops to ${pct(scoreOf(s.afterLoss))} (${pct(all)} overall). <b>Take a break after losing.</b>`, `${s.afterLoss.length} games played within 45 min of a loss`);
  }
  if (s.late.length >= 4 && s.first.length >= 4) {
    const d = scoreOf(s.first) - scoreOf(s.late);
    if (d >= 12) push(d * Math.sqrt(s.late.length), pct(scoreOf(s.late)), `From the 4th game of a session, you score ${pct(scoreOf(s.late))}, vs ${pct(scoreOf(s.first))} in your first game. <b>Shorter sessions</b> would win you points.`, `${s.late.length} long-session games`);
  }
  const W = games.filter((g) => g.me === 'w');
  const B = games.filter((g) => g.me === 'b');
  if (W.length >= 5 && B.length >= 5) {
    const d = scoreOf(W) - scoreOf(B);
    if (Math.abs(d) >= 12) push(Math.abs(d) * Math.sqrt(Math.min(W.length, B.length)), pct(scoreOf(d > 0 ? B : W)), `With ${d > 0 ? 'Black' : 'White'} you score ${pct(scoreOf(d > 0 ? B : W))}, vs ${pct(scoreOf(d > 0 ? W : B))} with ${d > 0 ? 'White' : 'Black'}. Your ${d > 0 ? 'Black' : 'White'} repertoire needs work.`, `${W.length} games as White, ${B.length} as Black`);
  }
  ['w', 'b'].forEach((c) => {
    const ops = openingGroups(games, c).filter((o) => o.list.length >= 4);
    ops.forEach((o) => {
      if (o.s <= 35) push((all - o.s) * Math.sqrt(o.list.length), pct(o.s), `The <b>${esc(o.name)}</b> as ${c === 'w' ? 'White' : 'Black'} costs you points: ${pct(o.s)} in ${o.list.length} games.`, 'Consider another line, or train it');
      if (o.s >= 70) push((o.s - all) * Math.sqrt(o.list.length) * 0.8, pct(o.s), `The <b>${esc(o.name)}</b> as ${c === 'w' ? 'White' : 'Black'} is your weapon: ${pct(o.s)} in ${o.list.length} games.`, 'Play it more');
    });
  });
  const weaker = games.filter((g) => g.elo && g.oppElo && g.oppElo - g.elo <= -50);
  if (weaker.length >= 5 && scoreOf(weaker) < 60) push((65 - scoreOf(weaker)) * Math.sqrt(weaker.length), pct(scoreOf(weaker)), `Against weaker players you only score ${pct(scoreOf(weaker))}. You drop points you should win: <b>play solid, no rush</b>.`, `${weaker.length} games against lower-rated opponents`);
  const losses = games.filter((g) => g.result === 'loss' && endKind(g));
  const onTime = losses.filter((g) => endKind(g) === 'On time');
  if (losses.length >= 5 && onTime.length / losses.length >= 0.25) push((onTime.length / losses.length) * 100 * Math.sqrt(losses.length) * 0.6, `${onTime.length}/${losses.length}`, `of your losses are <b>on time</b>. Speed up in the opening to keep time for the critical moments.`, '');
  const threw = games.filter((g) => g.threw);
  if (threw.length >= 3) push(threw.length * 8, String(threw.length), `games where you <b>had a winning position and didn't win</b>. Trade pieces when you're ahead.`, '');
  return out.sort((a, b) => b.weight - a.weight).slice(0, 4);
}

function lineChart(box, pts, { lo, hi, fmt, label }) {
  const W = box.clientWidth;
  const H = 220;
  const pad = { l: 42, r: 12, t: 12, b: 26 };
  if (!pts.length || !W) { box.innerHTML = '<p class="mut small">Not enough data yet.</p>'; return; }
  const x = (i) => pad.l + (pts.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (pts.length - 1)) * (W - pad.l - pad.r));
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((v) => (hi - lo) / v <= 5) || 1000;
  let grid = '';
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) { grid += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${pad.l - 8}" y="${y(v) + 4}" class="ax" text-anchor="end">${fmt(v)}</text>`; }
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${label}">${grid}
    <text x="${pad.l}" y="${H - 6}" class="ax">${fmtDate(pts[0].g.ts)}</text><text x="${W - pad.r}" y="${H - 6}" class="ax" text-anchor="end">${fmtDate(pts[pts.length - 1].g.ts)}</text>
    <path d="${path}" class="avg"/>${pts.length <= 60 ? pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="3" class="dot"/>`).join('') : ''}
    <line class="xh" y1="${pad.t}" y2="${H - pad.b}" visibility="hidden"/><circle r="5.5" class="hov" visibility="hidden"/></svg>`;
  const svg = box.querySelector('svg');
  const tip = $('#tip');
  const near = (e) => { const px = e.clientX - svg.getBoundingClientRect().left; let k = 0; pts.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(k) - px)) k = i; }); return k; };
  svg.onmousemove = (e) => {
    const k = near(e);
    const p = pts[k];
    const xh = svg.querySelector('.xh');
    const hv = svg.querySelector('.hov');
    xh.setAttribute('x1', x(k)); xh.setAttribute('x2', x(k)); xh.setAttribute('visibility', 'visible');
    hv.setAttribute('cx', x(k)); hv.setAttribute('cy', y(p.v)); hv.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.innerHTML = `<div class="t1">${fmtDate(p.g.ts)} · ${side(p.g.me)} vs ${esc(p.g.opp || 'Opponent')}</div>
      <div class="t2"><span>${label}</span><b>${fmt(p.v)}</b></div>${p.extra ? `<div class="t2"><span>${p.extra[0]}</span><b>${p.extra[1]}</b></div>` : ''}
      <div class="t2"><span>Result</span><b class="r-${p.g.result}">${RES[p.g.result]}</b></div><div class="t3">Click to open the review</div>`;
    placeTip(e);
  };
  svg.onmouseleave = () => { tip.hidden = true; svg.querySelector('.xh').setAttribute('visibility', 'hidden'); svg.querySelector('.hov').setAttribute('visibility', 'hidden'); };
  svg.onclick = (e) => openReview(pts[near(e)].g.id);
}
function placeTip(e) {
  const tip = $('#tip');
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(window.innerWidth - r.width - 12, e.clientX + 14) + 'px';
  tip.style.top = (e.clientY - r.height - 12 + window.scrollY) + 'px';
}

function renderInsights(g, prev) {
  $('#ins-basis').textContent = `${plural(g.length, 'game')}. Hover any row for details.`;
  const f = findings(g);
  $('#findings').innerHTML = f.length
    ? f.map((x, k) => `<article class="finding${k === 0 ? ' lead' : ''}"><div class="fb">${x.big}</div><p>${x.text}</p>${x.sub ? `<small>${x.sub}</small>` : ''}</article>`).join('')
    : '<p class="mut">Play and review a few more games: the clearest patterns in your results will show up here.</p>';
  $('#findings').querySelectorAll('.finding').forEach((el, k) => { if (k >= CONFIG.FREE_FINDINGS) lockSection(el, 'findings', 'Another pattern found'); });

  // Headline numbers
  const kinds = {};
  g.forEach((x) => { const k = tcKind(x.tc) || 'other'; kinds[k] = (kinds[k] || 0) + 1; });
  const mainKind = $('#tc').value || Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a])[0];
  const rated = g.filter((x) => x.elo && (tcKind(x.tc) || 'other') === mainKind);
  const r = wdl(g);
  const ok = prev.length >= 5;
  const dl = (now, before, inv) => (ok && before != null ? delta(now, before, inv) : '');
  $('#kpis').innerHTML = `
    <div class="kpi"><span>Score</span><b>${pct(scoreOf(g))}</b><em class="flat">${r.w} won · ${r.d} drawn · ${r.l} lost</em></div>
    <div class="kpi"><span>Accuracy</span><b style="color:${accColor(avg(g.map((x) => x.acc)))}">${avg(g.map((x) => x.acc)).toFixed(1)}</b>${dl(avg(g.map((x) => x.acc)), avg(prev.map((x) => x.acc)))}</div>
    <div class="kpi"><span>Game rating</span><b class="gold">${Math.round(avg(g.map((x) => x.perf).filter(Boolean)) / 10) * 10 || '–'}</b>${dl(avg(g.map((x) => x.perf).filter(Boolean)), avg(prev.map((x) => x.perf).filter(Boolean)))}</div>
    <div class="kpi"><span>${mainKind ? cap1(mainKind) + ' rating' : 'Rating'}</span><b>${rated.length ? rated[rated.length - 1].elo : '–'}</b>${rated.length >= 2 ? `<em class="${rated[rated.length - 1].elo >= rated[0].elo ? 'up' : 'down'}">${rated[rated.length - 1].elo >= rated[0].elo ? '▲' : '▼'} ${Math.abs(rated[rated.length - 1].elo - rated[0].elo)} over these games</em>` : ''}</div>
    <div class="kpi"><span>Blunders per game</span><b>${avg(g.map((x) => x.counts.blunder || 0)).toFixed(1)}</b>${dl(avg(g.map((x) => x.counts.blunder || 0)), avg(prev.map((x) => x.counts.blunder || 0)), true)}</div>`;

  $('#rating-note').textContent = mainKind ? `${cap1(mainKind)} games, rating before each game` : '';
  const rv = rated.map((x) => x.elo);
  lineChart($('#rating-chart'), rated.map((x) => ({ v: x.elo, g: x, extra: ['Accuracy', x.acc.toFixed(1)] })), { lo: Math.floor(((rv.length ? Math.min(...rv) : 0) - 30) / 50) * 50, hi: Math.ceil(((rv.length ? Math.max(...rv) : 100) + 30) / 50) * 50, fmt: (v) => Math.round(v), label: 'Rating' });

  renderRepertoire($('#op-w'), g, 'w');
  renderRepertoire($('#op-b'), g, 'b');

  const timed = g.filter((x) => when(x) != null);
  $('#tod-note').textContent = timed.length < g.length ? `${timed.length} of ${g.length} games have a known time` : 'Your local time';
  $('#tod').innerHTML = scoreRows(TOD.map(([label, sub, h0, h1]) => ({ label, sub, list: timed.filter((x) => { const h = new Date(when(x)).getHours(); return h >= h0 && h < h1; }) })));
  $('#dow').innerHTML = scoreRows(DOW.map((label, k) => ({ label, list: timed.filter((x) => (new Date(when(x)).getDay() + 6) % 7 === k) })));
  $('#opp').innerHTML = scoreRows(OPP.map(([label, sub, a, b]) => ({ label, sub, list: g.filter((x) => x.elo && x.oppElo && x.oppElo - x.elo >= a && x.oppElo - x.elo < b) })));
  const s = sessions(g);
  $('#tilt').innerHTML = scoreRows([{ label: 'After a win', list: s.afterWin }, { label: 'After a draw', list: s.afterDraw }, { label: 'After a loss', list: s.afterLoss }, { label: 'First game of a session', list: s.first }, { label: '4th game or later', list: s.late }]) + '<p class="mut small">A session = games less than 45 minutes apart.</p>';

  const ends = (res) => {
    const list = g.filter((x) => x.result === res && endKind(x));
    const c = {};
    list.forEach((x) => { const k = endKind(x); c[k] = (c[k] || 0) + 1; });
    const keys = Object.keys(c).sort((a, b) => c[b] - c[a]);
    return keys.length ? keys.map((k) => `<div class="erow"><span>${k}</span><span class="sb"><i style="width:${(c[k] / list.length) * 100}%"></i></span><b>${c[k]}</b></div>`).join('') : '<p class="mut small">No data yet.</p>';
  };
  $('#ends').innerHTML = `<div class="ends"><div><h4>You win by</h4>${ends('win')}</div><div><h4>You lose by</h4>${ends('loss')}</div></div>`;

  const ph = [['o', 'Opening'], ['m', 'Middlegame'], ['e', 'Endgame']].map(([k, label]) => { const v = g.map((x) => x.phases[k]).filter((y) => y != null); return { label, v: avg(v), n: v.length }; });
  const weakest = ph.filter((p) => p.n >= 3).reduce((a, b) => (!a || b.v < a.v ? b : a), null);
  $('#phases').innerHTML = ph.map((p) => `<div class="srow${p === weakest ? ' worst' : ''}" data-tip="${esc(`${plural(p.n, 'game')} reached this phase`)}"><span class="sl">${p.label}<small>${plural(p.n, 'game')}</small></span><span class="sb"><i style="width:${p.v || 0}%"></i></span><b>${p.v == null ? '–' : p.v.toFixed(1)}</b></div>`).join('') + (weakest ? `<p class="mut small">Weakest: <b class="txt">${weakest.label.toLowerCase()}</b>.</p>` : '');

  $('#tcs').innerHTML = scoreRows(['bullet', 'blitz', 'rapid', 'daily'].map((k) => ({ label: cap1(k), list: g.filter((x) => tcKind(x.tc) === k) })).filter((x) => x.list.length));
  $('#len').innerHTML = scoreRows([['Short', 'under 30 moves', 0, 60], ['Medium', '30–50 moves', 60, 100], ['Long', '50+ moves', 100, 1e9]].map(([label, sub, a, b]) => ({ label, sub, list: g.filter((x) => (x.plies || 0) >= a && (x.plies || 0) < b && x.plies) })));

  const roll = g.map((_, i) => avg(g.slice(Math.max(0, i - 4), i + 1).map((v) => v.acc)));
  $('#chart-note').textContent = 'Line: 5-game average';
  lineChart($('#chart'), g.map((x, i) => ({ v: roll[i], g: x, extra: ['This game', x.acc.toFixed(1)] })), { lo: Math.max(0, Math.floor((Math.min(...roll) - 5) / 10) * 10), hi: 100, fmt: (v) => Math.round(v), label: '5-game average' });
  renderRivals(g);
  ['#op-w', '#tod', '#dow', '#opp', '#tilt', '#ends', '#len', '#chart'].forEach((sel) => lockSection($(sel).closest('.ins-block'), 'insights'));
}
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function delta(now, prev, invert) {
  if (now == null || prev == null) return '';
  const d = now - prev;
  if (Math.abs(d) < 0.05) return '<em class="flat">same as before</em>';
  const good = invert ? d < 0 : d > 0;
  return `<em class="${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d) >= 10 ? Math.round(Math.abs(d)) : Math.abs(d).toFixed(1)} vs the games before</em>`;
}

function renderGames(g) {
  $('#games').innerHTML = `<thead><tr><th>Date</th><th>Opponent</th><th>Result</th><th class="r">Accuracy</th><th class="r">Game rating</th><th class="r">Mistakes</th><th>Opening</th></tr></thead><tbody>` +
    [...g].reverse().map((x) => `<tr data-id="${esc(x.id)}"><td class="mut">${fmtDate(x.ts)}</td>
      <td>${side(x.me)}${esc(x.opp || 'Opponent')} ${x.oppElo ? `<span class="mut">${x.oppElo}</span>` : ''}</td>
      <td><span class="res r-${x.result}">${RES[x.result]}</span>${endKind(x) && x.result !== 'draw' ? `<small class="mut"> · ${endKind(x).toLowerCase()}</small>` : ''}</td>
      <td class="r" style="color:${accColor(x.acc)}"><b>${x.acc.toFixed(1)}</b></td>
      <td class="r">${x.perf || '–'}</td>
      <td class="r">${(x.counts.blunder || 0) + (x.counts.mistake || 0) + (x.counts.miss || 0)}</td>
      <td class="mut ell">${esc(x.opening || '')}</td></tr>`).join('') + '</tbody>';
}

/* ================= Free usage, streak ================= */
let usage = { day: '', n: 0 };
let streak = { last: '', count: 0, best: 0 };
let themed = false;
const localDay = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function freeLeft() {
  if (isPro()) return Infinity;
  const used = usage.day === localDay() ? usage.n : 0;
  return Math.max(0, CONFIG.FREE_DAILY_POSITIONS - used);
}
function useOne() {
  if (isPro()) return;
  if (usage.day !== localDay()) usage = { day: localDay(), n: 0 };
  usage.n++;
  if (hasExt) chrome.storage.local.set({ usage }).catch(() => {});
}
function bumpStreak() {
  const d = localDay();
  if (streak.last === d) return;
  streak.count = streak.last === localDay(Date.now() - DAY) ? streak.count + 1 : 1;
  streak.last = d;
  streak.best = Math.max(streak.best || 0, streak.count);
  if (hasExt) chrome.storage.local.set({ streak }).catch(() => {});
}
const streakNow = () => (streak.last === localDay() || streak.last === localDay(Date.now() - DAY) ? streak.count : 0);
const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.3 1.6 1.1 2.6 2.3 3C11 8.6 11.2 5.6 12 3z"/></svg>';

/* ================= This week ================= */
function renderWeekly(list) {
  const now = Date.now();
  const wk = list.filter((x) => now - x.ts < 7 * DAY);
  const pv = list.filter((x) => now - x.ts >= 7 * DAY && now - x.ts < 14 * DAY);
  const el = $('#weekly');
  if (!wk.length) {
    el.innerHTML = `<div class="wk-h"><h2>This week ${proTag}</h2><span class="mut">${fmtDate(now - 6 * DAY)} – ${fmtDate(now)}</span></div><p class="mut">No reviewed games in the last 7 days. Play a game, or import your recent ones.</p>`;
    lockSection(el, 'weekly');
    return;
  }
  const acc = avg(wk.map((x) => x.acc));
  const accP = pv.length ? avg(pv.map((x) => x.acc)) : null;
  const sc = scoreOf(wk);
  const scP = pv.length ? scoreOf(pv) : null;
  const kinds = {};
  wk.forEach((x) => { const k = tcKind(x.tc) || 'other'; kinds[k] = (kinds[k] || 0) + 1; });
  const mk = Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a])[0];
  const rated = list.filter((x) => x.elo && (tcKind(x.tc) || 'other') === mk);
  const before = rated.filter((x) => now - x.ts >= 7 * DAY).pop();
  const lastR = rated[rated.length - 1];
  const dR = before && lastR ? lastR.elo - before.elo : null;
  const best = wk.reduce((a, b) => (b.acc > a.acc ? b : a));
  const errs = errorsOf(wk).sort((a, b) => b.loss - a.loss);
  const worst = errs[0];
  const d = (v, p, unit = '') => (p == null ? '' : `<em class="${v - p >= 0 ? 'up' : 'down'}">${v - p >= 0 ? '▲' : '▼'} ${Math.abs(v - p) >= 10 ? Math.round(Math.abs(v - p)) : Math.abs(v - p).toFixed(1)}${unit} vs last week</em>`);
  el.innerHTML = `<div class="wk-h"><h2>This week ${proTag}</h2><span class="mut">${fmtDate(now - 6 * DAY)} – ${fmtDate(now)}</span></div>
    <div class="wk-grid">
      <div class="wk-k"><span>Games</span><b>${wk.length}</b>${pv.length ? `<em class="flat">${pv.length} the week before</em>` : ''}</div>
      <div class="wk-k"><span>Score</span><b>${pct(sc)}</b>${d(sc, scP, ' pts')}</div>
      <div class="wk-k"><span>Accuracy</span><b>${acc.toFixed(1)}</b>${d(acc, accP)}</div>
      <div class="wk-k"><span>${mk ? cap1(mk) + ' rating' : 'Rating'}</span><b>${lastR ? lastR.elo : '–'}</b>${dR != null ? `<em class="${dR >= 0 ? 'up' : 'down'}">${dR >= 0 ? '▲' : '▼'} ${Math.abs(dR)} this week</em>` : ''}</div>
    </div>
    <div class="wk-row">
      <button class="wk-card" data-open="${esc(best.id)}"><span>Best game</span><b>${best.acc.toFixed(1)} accuracy</b><small>${side(best.me)} vs ${esc(best.opp || 'Opponent')} · ${fmtDate(best.ts)}</small></button>
      ${worst ? `<button class="wk-card bad" data-wtrain="1"><span>Mistake of the week</span><b>${esc(worst.played)} on move ${worst.no}${worst.bestSan ? `, ${esc(worst.bestSan)} was the move` : ''}</b><small>vs ${esc(worst.game.opp || 'Opponent')} · Train it now →</small></button>` : ''}
    </div>`;
  el.querySelector('[data-open]').onclick = () => openReview(best.id);
  const wt = el.querySelector('[data-wtrain]');
  if (wt) wt.onclick = () => startTraining([worst], 'Mistake of the week');
  lockSection(el, 'weekly');
}

/* ================= Rivals ================= */
function renderRivals(g) {
  const map = new Map();
  g.forEach((x) => { if (!x.opp) return; const k = x.opp.toLowerCase(); if (!map.has(k)) map.set(k, { name: x.opp, list: [] }); map.get(k).list.push(x); });
  const rows = [...map.values()].filter((r) => r.list.length >= 2).map((r) => ({ ...r, s: scoreOf(r.list) })).sort((a, b) => b.list.length - a.list.length).slice(0, 6);
  if (!rows.length) { $('#rivals').innerHTML = '<p class="mut small">Play the same opponent twice and they show up here.</p>'; return; }
  const nem = rows.filter((r) => r.s < 50).sort((a, b) => a.s - b.s)[0];
  const fav = rows.filter((r) => r.s > 50).sort((a, b) => b.s - a.s)[0];
  $('#rivals').innerHTML = rows.map((r) => {
    const x = wdl(r.list);
    const tag = r === nem ? '<em class="tag bad">Nemesis</em>' : r === fav ? '<em class="tag good">Favourite opponent</em>' : '';
    return `<div class="op-row" data-tip="${esc(tipFor(r.list))}"><div class="op-t"><span class="op-n">${esc(r.name)}</span>${tag}</div>
      <div class="op-m"><span class="rec">${x.w}–${x.d}–${x.l}</span><b>${pct(r.s)}</b><small>${plural(r.list.length, 'game')}</small></div></div>`;
  }).join('');
}

/* ================= Chess DNA ================= */
const clamp = (v) => Math.max(0, Math.min(100, v));
const AXES = [
  ['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame'], ['tactics', 'Tactics'],
  ['defense', 'Defense'], ['clock', 'Clock'], ['composure', 'Composure'], ['conversion', 'Conversion'],
];
const AXIS_TXT = {
  opening: ['You come out of the opening with good positions.', 'You lose points early. Check the Openings tab for the line that hurts.'],
  middlegame: ['You handle complex middlegames well.', 'The middlegame is where your accuracy drops. Slow down when the position gets messy.'],
  endgame: ['You convert endgames with precision.', 'Endgames cost you points. Activate your king and push passed pawns.'],
  tactics: ['You rarely miss a tactic or hang a piece.', 'Loose pieces and missed tactics cost you games. Do the blunder check before every move.'],
  defense: ['Your king is hard to attack.', 'You walk into attacks and checks. Look at your opponent\'s checks first.'],
  clock: ['You manage your clock well.', 'Time trouble and fast moves cost you points. Save time in the opening.'],
  composure: ['A loss doesn\'t shake you: you play the next game just as well.', 'After a loss, your results drop. Take a break before the next game.'],
  conversion: ['When you\'re winning, you win.', 'You let winning positions slip. Simplify when you\'re ahead.'],
};
function dnaAxes(g) {
  const errs = errorsOf(g);
  const per = (keys) => errs.filter((e) => keys.includes(e.motif)).length / g.length;
  const ph = (k) => { const v = g.map((x) => x.phases && x.phases[k]).filter((y) => y != null); return v.length >= 3 ? avg(v) : null; };
  const timed = g.filter((x) => x.rushed != null);
  const losses = g.filter((x) => x.result === 'loss' && endKind(x));
  const s = sessions(g);
  const overall = scoreOf(g);
  return {
    opening: ph('o'),
    middlegame: ph('m'),
    endgame: ph('e'),
    tactics: g.some((x) => x.errors) ? clamp(100 - 22 * per(['hanging', 'missed_win', 'mate_missed', 'unpunished'])) : null,
    defense: g.some((x) => x.errors) ? clamp(100 - 35 * per(['mate_allowed', 'check'])) : null,
    clock: timed.length >= 3 ? clamp(100 - avg(timed.map((x) => x.rushed)) * 18 - (losses.length ? (losses.filter((x) => endKind(x) === 'On time').length / losses.length) * 40 : 0)) : null,
    composure: s.afterLoss.length >= 3 ? clamp(75 + (scoreOf(s.afterLoss) - overall)) : null,
    conversion: g.length >= 5 ? clamp(100 - (g.filter((x) => x.threw).length / g.length) * 250) : null,
  };
}
const ARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16l-5.4 3 1.2-6-4.5-4.2 6.1-.7z"/></svg>';
function archetype(g, a) {
  const avgPlies = avg(g.map((x) => x.plies).filter(Boolean)) || 70;
  const avgTime = avg(g.map((x) => x.avgTime).filter((v) => v != null));
  const bril = avg(g.map((x) => x.counts.brilliant || 0));
  const blund = avg(g.map((x) => x.counts.blunder || 0));
  const drawRate = g.filter((x) => x.result === 'draw').length / g.length;
  const v = (k, d = 70) => (a[k] == null ? d : a[k]);
  const list = [
    { name: 'The Tactician', desc: 'You see combinations and punish loose pieces. Your games are sharp, and tactics decide them.', score: v('tactics') - 60 + bril * 200 },
    { name: 'The Grinder', desc: 'You win long games. You keep pressing, squeeze small edges and outlast your opponents in the endgame.', score: (avgPlies - 75) * 1.2 + (v('endgame') - v('middlegame')) },
    { name: 'The Speedster', desc: 'You play fast and on instinct. Your clock is a weapon, as long as speed doesn\'t turn into blunders.', score: avgTime != null ? (6 - avgTime) * 8 : -99 },
    { name: 'The Theorist', desc: 'Your openings are your strength: you come out of them with better positions than your opponents.', score: (v('opening') - (v('middlegame') + v('endgame')) / 2) * 2.5 },
    { name: 'The Rock', desc: 'You rarely blunder. Solid and patient, you make your opponents find a way through.', score: (0.6 - blund) * 60 },
    { name: 'The Fighter', desc: 'You play for a result: few draws, decisive games, and you bounce back after a loss.', score: (0.12 - drawRate) * 150 + (v('composure') - 72) },
  ];
  return list.reduce((x, y) => (y.score > x.score ? y : x));
}
function radar(a) {
  const R = 118;
  const C = 160;
  const n = AXES.length;
  const pt = (i, r) => { const t = -Math.PI / 2 + (i / n) * Math.PI * 2; return [C + Math.cos(t) * r, C + Math.sin(t) * r]; };
  let grid = '';
  [25, 50, 75, 100].forEach((lv) => { grid += `<polygon points="${AXES.map((_, i) => pt(i, (R * lv) / 100).join(',')).join(' ')}" class="rg"/>`; });
  AXES.forEach((_, i) => { const [x, y] = pt(i, R); grid += `<line x1="${C}" y1="${C}" x2="${x}" y2="${y}" class="rg"/>`; });
  const poly = AXES.map(([k], i) => pt(i, (R * (a[k] == null ? 50 : a[k])) / 100).join(',')).join(' ');
  const labels = AXES.map(([k, label], i) => {
    const [x, y] = pt(i, R + 22);
    const anchor = Math.abs(x - C) < 8 ? 'middle' : x > C ? 'start' : 'end';
    return `<text x="${x}" y="${y + 4}" text-anchor="${anchor}" class="rl${a[k] == null ? ' na' : ''}">${label}</text><text x="${x}" y="${y + 19}" text-anchor="${anchor}" class="rv">${a[k] == null ? 'no data' : Math.round(a[k])}</text>`;
  }).join('');
  const dots = AXES.map(([k], i) => (a[k] == null ? '' : `<circle cx="${pt(i, (R * a[k]) / 100)[0]}" cy="${pt(i, (R * a[k]) / 100)[1]}" r="3.5" class="rd"/>`)).join('');
  return `<svg viewBox="-60 -10 440 350" class="radar" role="img" aria-label="Your Chess DNA">${grid}<polygon points="${poly}" class="rp"/>${dots}${labels}</svg>`;
}
const PIECE_NAME = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
function renderDNA(g) {
  const a = dnaAxes(g);
  const arch = archetype(g, a);
  const known = AXES.filter(([k]) => a[k] != null).sort((x, y) => a[y[0]] - a[x[0]]);
  const strong = known.slice(0, 2);
  const weak = known.slice(-2).reverse().filter((x) => !strong.includes(x));
  $('#dna-top').innerHTML = `<div class="dna-card">
      <div class="dna-arch"><span class="dna-ic">${ARCH_ICON}</span><span class="mut">Your playing style</span><h2>${arch.name}</h2><p>${arch.desc}</p>
      <div class="dna-meta">${plural(g.length, 'game')} analyzed</div></div>
      <div class="dna-radar">${radar(a)}</div></div>`;

  // Details (Pro)
  const errs = errorsOf(g);
  const sq = {};
  const pieces = {};
  const byMove = [0, 0, 0, 0, 0];
  errs.forEach((e) => {
    try {
      const m = new Chess(e.fen).move(e.played);
      if (!m) return;
      const to = e.fen.split(' ')[1] === 'w' ? m.to : 'abcdefgh'[7 - (m.to.charCodeAt(0) - 97)] + (9 - +m.to[1]);   // seen from your side
      sq[to] = (sq[to] || 0) + 1;
      pieces[m.piece] = (pieces[m.piece] || 0) + 1;
    } catch (x) { /* unreadable move */ }
    byMove[Math.min(4, Math.floor((e.no - 1) / 10))]++;
  });
  const mx = Math.max(1, ...Object.values(sq));
  let heat = '';
  for (let r = 8; r >= 1; r--) for (let f = 0; f < 8; f++) {
    const s = 'abcdefgh'[f] + r;
    const v = sq[s] || 0;
    heat += `<div class="hm-sq ${(f + r) % 2 ? 'l' : 'd'}" data-tip="${esc(plural(v, 'mistake'))}"><i style="opacity:${v ? 0.18 + 0.82 * (v / mx) : 0}"></i>${v ? `<span>${v}</span>` : ''}</div>`;
  }
  const hot = Object.entries(sq).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([s]) => s);
  const pTot = Object.values(pieces).reduce((x, y) => x + y, 0) || 1;
  const pRows = Object.entries(pieces).sort((x, y) => y[1] - x[1]).map(([p, n], k) => `<div class="srow${k === 0 ? ' worst' : ''}"><span class="sl">${PIECE_NAME[p]}</span><span class="sb"><i style="width:${(n / pTot) * 100}%"></i></span><b>${n}</b></div>`).join('');
  const wTot = Math.max(1, ...byMove);
  const wRows = ['Moves 1–10', 'Moves 11–20', 'Moves 21–30', 'Moves 31–40', 'Move 41+'].map((label, k) => `<div class="srow${byMove[k] === wTot ? ' worst' : ''}"><span class="sl">${label}</span><span class="sb"><i style="width:${(byMove[k] / wTot) * 100}%"></i></span><b>${byMove[k]}</b></div>`).join('');
  const topPiece = Object.entries(pieces).sort((x, y) => y[1] - x[1])[0];
  $('#dna-details').innerHTML = `
    <div class="dna-sw">
      <div class="ins-block"><div class="ib-h"><h2>Your strengths ${proTag}</h2></div>${strong.map(([k, label]) => `<div class="sw good"><b>${label} <span>${Math.round(a[k])}</span></b><p>${AXIS_TXT[k][0]}</p></div>`).join('') || '<p class="mut small">Not enough data yet.</p>'}</div>
      <div class="ins-block"><div class="ib-h"><h2>What holds you back ${proTag}</h2></div>${weak.map(([k, label]) => `<div class="sw bad"><b>${label} <span>${Math.round(a[k])}</span></b><p>${AXIS_TXT[k][1]}</p></div>`).join('') || '<p class="mut small">Not enough data yet.</p>'}</div>
    </div>
    <div class="ins-grid">
      <div class="ins-block"><div class="ib-h"><h2>Where you blunder ${proTag}</h2><span class="mut">Squares your mistakes land on, from your side</span></div>
        <div class="heat">${heat}</div></div>
      <div class="ins-block"><div class="ib-h"><h2>Which piece ${proTag}</h2><span class="mut">The piece you moved when you went wrong</span></div>${pRows || '<p class="mut small">No mistakes recorded yet.</p>'}
        ${topPiece ? `<p class="mut small">Your <b class="txt">${PIECE_NAME[topPiece[0]].toLowerCase()}</b> moves need the most care.</p>` : ''}
        <div class="ib-h" style="margin-top:22px"><h2>When</h2></div>${wRows}</div>
    </div>`;
  lockSection($('#dna-details'), 'dna', 'Your full Chess DNA');
}

/* ================= Opening tree (your own games) ================= */
const tree = { color: 'w', path: [] };
function sansOf(g) {
  if (g._sans) return g._sans;
  let t = String(g.pgn || '').replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\$\d+/g, ' ');
  t = t.replace(/\d+\.(\.\.)?/g, ' ');
  g._sans = t.split(/\s+/).filter((x) => x && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(x)).map((x) => x.replace(/[!?]+$/, ''));
  return g._sans;
}
const moveLabel = (ply, san) => (ply % 2 === 0 ? `${ply / 2 + 1}. ${san}` : `${(ply + 1) / 2}… ${san}`);
function miniBoard(fen, orient) {
  const c = new Chess(fen);
  let h = '';
  for (let dr = 0; dr < 8; dr++) for (let dc = 0; dc < 8; dc++) {
    const f = orient === 'w' ? dc : 7 - dc;
    const r = orient === 'w' ? 8 - dr : dr + 1;
    const p = c.get('abcdefgh'[f] + r);
    h += `<div class="sq ${(f + r) % 2 ? 'd' : 'l'}">${p ? `<div class="pc ${p.color}${p.type}"></div>` : ''}</div>`;
  }
  return `<div class="board-box mini${themed ? ' themed' : ''}"><div class="board">${h}</div></div>`;
}
function renderTree(g) {
  const games = g.filter((x) => x.me === tree.color && x.pgn);
  const path = tree.path;
  const at = games.filter((x) => { const s = sansOf(x); return path.every((m, i) => s[i] === m); });
  const ply = path.length;
  const mine = (ply % 2 === 0 ? 'w' : 'b') === tree.color;
  const c = new Chess();
  try { path.forEach((m) => c.move(m)); } catch (x) { tree.path = []; return renderTree(g); }
  const next = new Map();
  at.forEach((x) => { const s = sansOf(x)[ply]; if (!s) return; if (!next.has(s)) next.set(s, []); next.get(s).push(x); });
  const rows = [...next.entries()].map(([san, list]) => ({ san, list, s: scoreOf(list), acc: avg(list.map((x) => x.acc)) })).sort((a, b) => b.list.length - a.list.length);
  // Vertical move path: one line per move number, each move clickable to go back there
  let pathRows = '';
  for (let i = 0; i < path.length; i += 2) {
    const mv = (k) => path[k] === undefined ? '<span></span>' : `<button class="pm${k === path.length - 1 ? ' on' : ''}" data-depth="${k + 1}">${esc(path[k])}</button>`;
    pathRows += `<div class="pr"><span class="pn">${i / 2 + 1}.</span>${mv(i)}${mv(i + 1)}</div>`;
  }
  const pathBox = `<div class="tree-path"><div class="tp-h"><span>Your line</span>${path.length ? '<button class="tp-back" data-depth="' + (path.length - 1) + '" title="One move back (← key)">↶ Back</button>' : ''}</div>
    <div class="tp-list">${path.length ? pathRows + '<button class="tp-reset" data-depth="0">↺ Back to the start</button>' : '<p class="tp-empty">Click a move on the right to follow your games. Your line will build up here.</p>'}</div></div>`;
  const top = rows[0];
  const hint = !rows.length ? 'No game goes further than this position.'
    : mine ? `Here you play <b>${esc(top.san)}</b> most often (${plural(top.list.length, 'game')}, ${pct(top.s)}).`
      : `Your opponents reply <b>${esc(top.san)}</b> most often (${plural(top.list.length, 'game')}). You score ${pct(top.s)} against it.`;
  $('#tree').innerHTML = `
    <div class="tree-top">
      <div class="seg"><button data-tc="w" class="${tree.color === 'w' ? 'on' : ''}">${side('w')}As White</button><button data-tc="b" class="${tree.color === 'b' ? 'on' : ''}">${side('b')}As Black</button></div>
    </div>
    <div class="tree-body">
      <div class="tree-board">${miniBoard(c.fen(), tree.color)}
        <div class="tree-stat"><b>${pct(scoreOf(at))}</b><span>score in ${plural(at.length, 'game')} from here</span></div></div>
      ${pathBox}
      <div class="tree-list">
        <div class="tree-h"><span>${mine ? 'Your move' : 'Their reply'}</span><p>${hint}</p></div>
        ${rows.map((r) => {
          const x = wdl(r.list);
          const tag = mine && r.list.length >= 3 ? (r.s < 40 ? '<em class="tag bad">Hurts you</em>' : r.s >= 65 ? '<em class="tag good">Strong</em>' : '') : '';
          const locked = !isPro() && ply >= CONFIG.FREE_TREE_DEPTH;
          return `<button class="tree-row" data-san="${esc(r.san)}" data-tip="${esc(tipFor(r.list))}">
            <span class="tm">${moveLabel(ply, r.san)}</span><span class="tg">${tag}${locked ? proTag : ''}</span>
            <span class="wdl"><i class="w" style="flex:${x.w}"></i><i class="d" style="flex:${x.d}"></i><i class="l" style="flex:${x.l}"></i></span>
            <b>${pct(r.s)}</b><small>${plural(r.list.length, 'game')}</small></button>`;
        }).join('') || '<p class="mut small">No more moves in your games.</p>'}
      </div>
    </div>`;
  tree.back = () => { if (tree.path.length) { tree.path = tree.path.slice(0, -1); renderTree(g); } };
  if (!tree.keys) {
    tree.keys = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' || $('#v-tree').hidden || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      e.preventDefault(); tree.back && tree.back();
    });
  }
  const tl = $('#tree .tp-list');
  if (tl) tl.scrollTop = tl.scrollHeight;   // always show the latest move, the list never moves
  $('#tree').querySelectorAll('[data-tc]').forEach((b) => { b.onclick = () => { tree.color = b.dataset.tc; tree.path = []; renderTree(g); }; });
  $('#tree').querySelectorAll('[data-depth]').forEach((b) => { b.onclick = () => { tree.path = path.slice(0, +b.dataset.depth); renderTree(g); }; });
  $('#tree').querySelectorAll('[data-san]').forEach((b) => {
    b.onclick = () => {
      if (!isPro() && ply >= CONFIG.FREE_TREE_DEPTH) { openPaywall('tree'); return; }
      tree.path = [...path, b.dataset.san];
      renderTree(g);
    };
  });
}

/* ---------------- Opening lessons: learn your own openings in 2 minutes ---------------- */
let lessons = {};
let BOOK = null;
async function loadBook() {
  if (BOOK) return BOOK;
  try { BOOK = await (await fetch('openings.json')).json(); } catch (x) { BOOK = {}; }
  return BOOK;
}
const famOf = (name) => String(name || '').split(':')[0].trim();
const lessonKey = (fam, color) => color + ':' + fam;

// The line you actually play in this opening (most common moves in your games).
// Where Stockfish found a mistake of yours, the lesson teaches the better move instead.
function mainLine(list, color, fam, errs) {
  const games = list.map(sansOf);
  const c = new Chess();
  const line = [];
  const notes = {};
  let name = fam;
  for (let ply = 0; ply < 18; ply++) {
    const at = games.filter((sx) => line.every((m, i) => sx[i] === m));
    if (!at.length || (at.length < 2 && line.length >= 10)) break;
    const cnt = new Map();
    at.forEach((sx) => { if (sx[ply]) cnt.set(sx[ply], (cnt.get(sx[ply]) || 0) + 1); });
    const ranked = [...cnt.entries()].sort((x, y) => y[1] - x[1]).map(([san]) => san);
    if (!ranked.length) break;
    let pick = ranked[0];
    if ((ply % 2 === 0 ? 'w' : 'b') === color) {
      const k = epd(c.fen());
      const err = errs.find((e) => e.played === pick && epd(e.fen) === k && e.best);
      if (err) {
        let better = err.bestSan;
        if (!better) { try { better = new Chess(c.fen()).move({ from: err.best.slice(0, 2), to: err.best.slice(2, 4), promotion: err.best[4] }).san; } catch (x) { better = null; } }
        if (better) { notes[ply] = pick; pick = better; }
      }
    }
    try { c.move(pick); } catch (x) { break; }
    line.push(pick);
    name = BOOK[epd(c.fen())] || name;
    if (notes[ply] !== undefined) break;   // the games stop following after a correction
  }
  while (line.length && ((line.length - 1) % 2 === 0 ? 'w' : 'b') !== color) line.pop();
  return { line, notes, name };
}

function lessonCards(g) {
  const out = [];
  ['w', 'b'].forEach((color) => {
    openingGroups(g, color).filter((o) => o.list.length >= 2).slice(0, 3).forEach((o, k) => out.push({ ...o, color, free: k === 0 }));
  });
  return out.sort((a, b) => b.list.length - a.list.length).slice(0, 6);
}

function renderLessons(g) {
  const box = $('#lessons');
  if (!box) return;
  const cards = lessonCards(g);
  if (!cards.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="ol-h">${gambit('happy', 56)}<div><h2>Learn your openings</h2><p class="mut">Built from your own games. Two minutes each: your line, the key ideas, and the mistakes you make in it.</p></div></div>
    <div class="ol-grid">${cards.map((o, i) => {
      const done = lessons[lessonKey(o.name, o.color)];
      const locked = !isPro() && !o.free;
      const weak = o.list.length >= 3 && o.s < 45;
      return `<button class="ol-card${done ? ' done' : ''}" data-ol="${i}">
        <span class="ol-top">${side(o.color)}<span>${o.color === 'w' ? 'As White' : 'As Black'}</span>${locked ? proTag : done ? '<em class="ol-ok">✓ Learned</em>' : '<em class="ol-min">2 min</em>'}</span>
        <b>${esc(o.name)}</b>
        <span class="ol-st">${plural(o.list.length, 'game')} · ${pct(o.s)}${weak ? ' · <i>costs you points</i>' : ''}</span>
      </button>`;
    }).join('')}</div>`;
  box.querySelectorAll('[data-ol]').forEach((b) => {
    b.onclick = () => {
      const o = cards[+b.dataset.ol];
      if (!isPro() && !o.free) { openPaywall('lesson'); return; }
      startLesson(o, g);
    };
  });
}

async function startLesson(o, g) {
  await loadBook();
  const fam = o.name;
  const errs = errorsOf(g.filter((x) => x.me === o.color && famOf(x.opening) === fam)).filter((e) => e.ply != null && e.ply < 30);
  const { line, notes, name } = mainLine(o.list, o.color, fam, errs);
  if (!line.length) { alert('Not enough moves in your games for this opening yet.'); return; }
  tr = { mode: 'lesson', fam, name, color: o.color, line, notes, games: o.list, score: o.s, errs, ply: 0,
    white: o.color === 'w', fen: new Chess().fen(), state: 'intro', last: null, mark: null, sel: null, tries: 0, busy: false,
    asks: line.filter((m, i) => (i % 2 === 0 ? 'w' : 'b') === o.color).length, firstTry: 0, say: null };
  $('#main-view').hidden = true;
  $('#trainer').hidden = false;
  window.scrollTo(0, 0);
  drawBoard();
  lessonPanel();
}

function lessonDots() {
  const n = tr.line.length;
  const k = Math.min(tr.ply, n);
  $('#tr-dots').innerHTML = `<div class="trp"><i style="width:${(k / n) * 100}%"></i></div><span>${tr.state === 'intro' ? '2 min' : `Move ${Math.min(Math.floor(k / 2) + 1, Math.ceil(n / 2))} / ${Math.ceil(n / 2)}`}</span>${tr.firstTry ? `<em>✓ ${tr.firstTry}</em>` : ''}`;
}
const lineText = (line, upto = line.length) => line.slice(0, upto).map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.\u00a0${m}` : m)).join(' ');

function lessonPanel(msg, kind) {
  lessonDots();
  const ideas = ideasFor(tr.fam, tr.color);
  if (tr.state === 'intro') {
    $('#tr-body').innerHTML = `
      <div class="pz-stage">${gambit('happy', 132, 'pz-g')}<div class="pz-say"><b>${esc(tr.fam)}</b><p>You play it in ${plural(tr.games.length, 'game')} and score ${pct(tr.score)}. Let's learn it properly.</p></div></div>
      <div class="ol-ideas"><span>3 things to remember</span><ol>${ideas.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>
      <p class="ol-how">Then you play your line, ${plural(tr.asks, 'move')}. Your opponent's moves are played for you.</p>
      <button class="primary pz-next" data-a="l-start">Play my line<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`;
    return;
  }
  if (tr.state === 'end') {
    const r = tr.asks ? tr.firstTry / tr.asks : 1;
    const C = 2 * Math.PI * 34;
    const n = tr.errs.length;
    $('#tr-body').innerHTML = `
      <div class="pz-end">
        <div class="pz-ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" class="bg"/><circle cx="40" cy="40" r="34" class="fg" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - r)}"/></svg><b>${tr.firstTry}<small>/${tr.asks}</small></b></div>
        ${gambit(r === 1 ? 'proud' : r >= 0.5 ? 'happy' : 'encourage', 88, 'pz-end-g')}
        <h2>${r === 1 ? 'You know it by heart!' : r >= 0.5 ? 'Nice, almost there' : 'Play it once more'}</h2>
        <p class="ol-name">${esc(tr.name)}</p>
      </div>
      <div class="ol-line">${esc(lineText(tr.line))}</div>
      <div class="ol-ideas"><span>Remember</span><ol>${ideas.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>
      ${n ? `<div class="ol-fix"><b>${plural(n, 'mistake')} in this opening</b><span>Positions from your own games, in the first 15 moves.</span><button class="primary" data-a="l-fix">Fix them now</button></div>` : '<p class="ol-how">No opening mistakes found in your games with this opening. Well done.</p>'}
      <div class="ol-btns"><button data-a="l-again">Play it again</button><button data-a="l-back">Back to my openings</button></div>`;
    return;
  }
  const mood = kind === 'bad' ? 'encourage' : kind === 'good' ? 'happy' : kind === 'hint' ? 'think' : 'normal';
  const title = tr.state === 'ask' ? 'Your move' : kind === 'good' ? 'Correct!' : msg ? 'Here it is' : 'Their move';
  if (tr.state === 'ask' && msg && kind === 'good') msg += ' <span class="ol-nx">Now your next move.</span>';
  $('#tr-body').innerHTML = `
    <div class="pz-stage">${gambit(mood, 132, 'pz-g')}<div class="pz-say ${kind || ''}"><b>${title}</b><p>${msg || (tr.state === 'ask' ? `${tr.notes[tr.ply] !== undefined ? 'Careful: you went wrong here in your games. Find the better move.' : `Play your move in the ${esc(tr.fam)}.`}` : '…')}</p></div></div>
    <div class="ol-line">${esc(lineText(tr.line, tr.ply)) || 'Starting position'}</div>
    ${tr.state === 'ask' ? `<div class="pz-act"><button data-a="l-hint">${TI.hint}<span>Hint</span></button><button data-a="l-show">${TI.show}<span>Show me</span></button></div>` : ''}`;
}

// Play the opponent's moves until it is your turn (or the line ends)
function lessonAdvance(msg, kind) {
  if (!tr || tr.mode !== 'lesson') return;
  if (tr.ply >= tr.line.length) { finishLesson(); return; }
  const mine = (tr.ply % 2 === 0 ? 'w' : 'b') === tr.color;
  if (mine) { tr.state = 'ask'; tr.tries = 0; tr.sel = null; drawBoard(); lessonPanel(msg, kind); return; }
  tr.state = 'auto';
  lessonPanel(msg, kind);
  drawBoard();
  const me = tr;
  setTimeout(() => {
    if (tr !== me) return;
    const c = new Chess(tr.fen);
    const m = c.move(tr.line[tr.ply]);
    tr.fen = c.fen(); tr.last = m; tr.mark = null; tr.ply++;
    drawBoard();
    lessonAdvance(msg, kind);
  }, msg ? 900 : 500);
}

function lessonMove(from, to) {
  const c = new Chess(tr.fen);
  let m;
  try { m = c.move({ from, to, promotion: 'q' }); } catch (x) { m = null; }
  tr.sel = null;
  if (!m) { drawBoard(); return; }
  const want = tr.line[tr.ply];
  if (m.san === want) {
    if (tr.tries === 0) tr.firstTry++;
    tr.fen = c.fen(); tr.last = m; tr.mark = 'good';
    const note = tr.notes[tr.ply];
    tr.ply++;
    drawBoard();
    lessonAdvance(`Yes, <b>${esc(m.san)}</b>!${note ? ` In your games you played <b>${esc(note)}</b> here, and Stockfish says it was a mistake.` : ''}`, 'good');
    return;
  }
  tr.tries++;
  const fen0 = tr.fen;
  tr.fen = c.fen(); tr.last = m; tr.mark = 'bad';
  drawBoard();
  const yours = tr.notes[tr.ply] === m.san;
  if (tr.tries >= 2) tr.sel = null;
  lessonPanel(yours ? `<b>${esc(m.san)}</b> is what you played in your games, and it was a mistake. Find better!` : `<b>${esc(m.san)}</b> isn't the move we're learning here. ${tr.tries >= 2 ? 'Use the hint.' : 'Try again.'}`, 'bad');
  const me = tr;
  setTimeout(() => { if (tr === me && tr.state === 'ask' && tr.fen === c.fen()) { tr.fen = fen0; tr.last = null; tr.mark = null; drawBoard(); } }, 800);
}

function lessonAction(a) {
  if (a === 'l-start') { tr.state = 'auto'; lessonAdvance(); return; }
  if (a === 'l-hint' && tr.state === 'ask') {
    const m = new Chess(tr.fen).move(tr.line[tr.ply]);
    tr.sel = m.from; tr.tries++;
    drawBoard();
    lessonPanel('Move the highlighted piece.', 'hint');
    return;
  }
  if (a === 'l-show' && tr.state === 'ask') {
    const c = new Chess(tr.fen);
    const m = c.move(tr.line[tr.ply]);
    tr.fen = c.fen(); tr.last = m; tr.mark = 'good'; tr.ply++; tr.sel = null;
    drawBoard();
    lessonAdvance(`The move is <b>${esc(m.san)}</b>.`, '');
    return;
  }
  if (a === 'l-again') { const o = { name: tr.fam, color: tr.color, list: tr.games, s: tr.score }; tr = null; startLesson(o, all); return; }
  if (a === 'l-fix') {
    const deck = tr.errs.slice().sort((x, y) => (isDue(y) - isDue(x)) || (y.ts || 0) - (x.ts || 0));
    tr = null;
    startTraining(deck, 'Opening mistakes');
    return;
  }
  if (a === 'l-back') stopTraining();
}

async function finishLesson() {
  tr.state = 'end';
  tr.ply = tr.line.length;
  tr.sel = null;
  drawBoard();
  lessonPanel();
  bumpStreak();
  const k = lessonKey(tr.fam, tr.color);
  const first = !lessons[k];
  lessons[k] = { ts: Date.now(), score: tr.firstTry, of: tr.asks };
  if (hasExt) { try { await chrome.storage.local.set({ lessons }); } catch (x) { /* storage unavailable */ } }
  if (first) toastXP('+20 XP · opening learned');
}
function toastXP(text) {
  const t = document.createElement('div');
  t.className = 'xp-toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2200);
  setTimeout(() => t.remove(), 2700);
}

function updateProButton() {
  const b = $('#pro-btn');
  if (!b) return;
  b.hidden = true;
}

/* ================= Levels, XP and trophies ================= */
const LEVELS = [[0, 'Pawn', 'p'], [150, 'Pawn II', 'p'], [350, 'Knight', 'n'], [650, 'Knight II', 'n'], [1000, 'Bishop', 'b'], [1500, 'Bishop II', 'b'], [2200, 'Rook', 'r'], [3000, 'Rook II', 'r'], [4000, 'Queen', 'q'], [5500, 'King', 'k'], [7500, 'Master', 'k'], [10000, 'Grandmaster', 'k']];
const G = {
  star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6l-5.4 2.9 1.2-6-4.5-4.2 6.1-.7z"/>',
  flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.3 1.6 1.1 2.6 2.3 3C11 8.6 11.2 5.6 12 3z"/>',
  target: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="12" cy="12" r="1.4"/>',
  crown: '<path d="M4 8l4 3 4-6 4 6 4-3-1.5 10h-13z"/>',
  book: '<path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/>',
  moon: '<path d="M15.5 3.5A8.5 8.5 0 1 0 20.5 15a7 7 0 0 1-5-11.5z"/>',
  sword: '<path d="M14.5 3.5H20v5.5l-9 9-2.5-2.5zM6 15l3 3-2 2-3-3z"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>',
  bolt: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
  trophy: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM5 5H3v2a3 3 0 0 0 3 3M19 5h2v2a3 3 0 0 1-3 3M10 14h4v3h2v3H8v-3h2z"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 0V4.5A3 3 0 0 0 9 4zm6 0a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 0V4.5A3 3 0 0 1 15 4z"/>',
  mate: '<path d="M8 21h8l-1-3H9zM9 17h6l1-6H8zM10 10h4V7h2V5h-2V3h-4v2H8v2h2z"/>',
};
const glyph = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${G[k]}</svg>`;

function playerStats() {
  const S = { games: all.length, wins: all.filter((g) => g.result === 'win').length };
  S.brilliant = all.reduce((n, g) => n + (g.counts.brilliant || 0), 0);
  S.best90 = all.filter((g) => g.acc >= 90).length;
  S.flawless = all.filter((g) => (g.moves || 0) >= 20 && !(g.counts.blunder || g.counts.mistake || g.counts.miss)).length;
  S.giant = all.filter((g) => g.result === 'win' && g.elo && g.oppElo && g.oppElo - g.elo >= 150).length;
  S.marathon = all.filter((g) => g.result === 'win' && (g.plies || 0) >= 100).length;
  S.mates = all.filter((g) => g.result === 'win' && endKind(g) === 'Checkmate').length;
  S.night = all.filter((g) => { const t = when(g); return g.result === 'win' && t != null && new Date(t).getHours() < 5; }).length;
  const ops = {};
  all.filter((g) => g.result === 'win' && g.opening).forEach((g) => { const k = g.opening.split(':')[0]; ops[k] = (ops[k] || 0) + 1; });
  S.specialist = Math.max(0, ...Object.values(ops));
  S.trained = Object.keys(srs).length;
  S.mastered = Object.values(srs).filter((x) => x.box >= 3).length;
  S.streak = Math.max(streak.best || 0, streakNow());
  return S;
}
const BADGES = [
  ['first', 'star', 'First steps', 'Review your first game', 'games', 1],
  ['ten', 'book', 'Regular', 'Review 10 games', 'games', 10],
  ['fifty', 'book', 'Student of the game', 'Review 50 games', 'games', 50],
  ['hundred', 'crown', 'Centurion', 'Review 100 games', 'games', 100],
  ['brilliant', 'star', 'Brilliant!', 'Play a brilliant move', 'brilliant', 1],
  ['sharp', 'target', 'Sharpshooter', 'Score 90+ accuracy in a game', 'best90', 1],
  ['flawless', 'shield', 'Flawless', 'A 20+ move game without a mistake', 'flawless', 1],
  ['giant', 'sword', 'Giant killer', 'Beat a player rated 150+ above you', 'giant', 1],
  ['mates', 'mate', 'Checkmate artist', 'Win 5 games by checkmate', 'mates', 5],
  ['marathon', 'bolt', 'Marathon', 'Win a game of 50+ moves', 'marathon', 1],
  ['specialist', 'book', 'Specialist', 'Win 5 games with the same opening', 'specialist', 5],
  ['night', 'moon', 'Night owl', 'Win a game between midnight and 5 am', 'night', 1],
  ['train10', 'brain', 'Training day', 'Train on 10 of your mistakes', 'trained', 10],
  ['master25', 'brain', 'It sticks', 'Master 25 positions', 'mastered', 25],
  ['streak3', 'flame', 'On fire', 'Train 3 days in a row', 'streak', 3],
  ['streak7', 'flame', 'Unstoppable', 'Train 7 days in a row', 'streak', 7],
  ['streak30', 'trophy', 'Iron will', 'Train 30 days in a row', 'streak', 30],
];
function badges() {
  const S = playerStats();
  return BADGES.map(([id, icon, title, desc, key, target]) => ({ id, icon, title, desc, target, value: Math.min(target, S[key] || 0), done: (S[key] || 0) >= target }));
}
function xpOf() {
  const S = playerStats();
  return S.games * 10 + S.trained * 3 + S.mastered * 15 + badges().filter((b) => b.done).length * 50 + Object.keys(lessons).length * 20;
}
function levelOf(xp) {
  let k = 0;
  LEVELS.forEach(([min], i) => { if (xp >= min) k = i; });
  const next = LEVELS[k + 1];
  return { n: k + 1, name: LEVELS[k][1], piece: LEVELS[k][2], min: LEVELS[k][0], next: next ? next[0] : null, nextName: next ? next[1] : null };
}

function homeGreeting(recent, due, n, last) {
  const st = streakNow();
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning!' : hour < 18 ? 'Hi!' : 'Good evening!';
  let mood = 'happy';
  let line = `${hello} Ready to get better today?`;
  if (!st && streak.best >= 2) { mood = 'sleepy'; line = `Your ${streak.best}-day streak fell asleep… ${n ? `${plural(n, 'position')} will wake it up.` : 'Review a game to start a new one.'}`; }
  else if (n) { mood = 'think'; line = `${hello} ${plural(n, 'position')} from your games ${n === 1 ? 'is' : 'are'} waiting for you.${st ? ` Keep your ${st}-day streak going!` : ''}`; }
  else if (last && last.result === 'win' && (last.counts.brilliant || 0) > 0) { mood = 'proud'; line = 'A brilliant move in your last game. I saw that!'; }
  else if (last && last.result === 'loss') { mood = 'encourage'; line = 'Last game slipped away. Let\'s find out why in your training below.'; }
  return `<div class="gb-home">${gambit(mood, 96)}<div class="gb-bubble big">${line}</div></div>`;
}

function renderHome(recent) {
  const xp = xpOf();
  const L = levelOf(xp);
  const pctL = L.next ? ((xp - L.min) / (L.next - L.min)) * 100 : 100;
  const errs = errorsOf(recent);
  const due = errs.filter(isDue).length;
  const n = Math.min(due, freeLeft());
  const last = all[all.length - 1];
  const got = badges().filter((b) => b.done).length;
  if (hasExt) chrome.storage.local.set({ homeCache: { n: L.n, name: L.name, pct: pctL } }).catch(() => {});
  $('#home').innerHTML = `${homeGreeting(recent, due, n, last)}
    <div class="hero-card">
      <div class="lvl">
        <div class="lvl-ring" style="--p:${pctL}"><i class="pc w${L.piece}"></i></div>
        <div class="lvl-t">
          <span class="lvl-k">Level ${L.n}</span>
          <b>${L.name}</b>
          <div class="lvl-bar"><i style="width:${pctL}%"></i></div>
          <small>${L.next ? `${xp - L.min} / ${L.next - L.min} XP to <b>${L.nextName}</b>` : `${xp} XP · top level`}</small>
        </div>
      </div>
      <div class="qa">
        <button class="qa-b gold" data-qa="train">${glyph('brain')}<span><b>Train now</b><small>${due ? (n ? plural(n, 'position') + ' waiting' : 'All positions are ready') : 'All done today'}</small></span></button>
        <button class="qa-b" data-qa="last">${glyph('target')}<span><b>Last game</b><small>${last ? `${RES[last.result]} vs ${esc(last.opp || 'opponent')}` : '–'}</small></span></button>
        <button class="qa-b" data-qa="dna">${glyph('star')}<span><b>Chess DNA</b><small>Your style and skills</small></span></button>
        <button class="qa-b" data-qa="scout">${glyph('sword')}<span><b>Scout a player</b><small>Before your next game</small></span>${proTag}</button>
        <button class="qa-b" data-qa="trophies">${glyph('trophy')}<span><b>Trophies</b><small>${got} of ${BADGES.length} unlocked</small></span></button>
        <button class="qa-b" data-qa="import">${glyph('bolt')}<span><b>Import games</b><small>From chess.com</small></span></button>
      </div>
    </div>`;
  if (hasExt && all.length >= CONFIG.ASK_REVIEW_AFTER && !rate.done && Date.now() > (rate.until || 0)) {
    $('#home').insertAdjacentHTML('beforeend', `<div class="rate-card"><span class="stars">★★★★★</span><div><b>Enjoying Chess Analyzer?</b>A quick review on the Chrome Web Store helps other players find it.</div><button class="primary" data-rate="go">Rate it</button><button class="ghost" data-rate="later">Later</button></div>`);
    $('#home').querySelectorAll('[data-rate]').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.rate === 'go') { rate = { done: true }; window.open(`https://chromewebstore.google.com/detail/${chrome.runtime.id}/reviews`, '_blank'); }
        else rate = { until: Date.now() + 14 * DAY };
        chrome.storage.local.set({ rate }).catch(() => {});
        b.closest('.rate-card').remove();
      };
    });
  }
  $('#home').querySelectorAll('[data-qa]').forEach((b) => {
    b.onclick = () => {
      const a = b.dataset.qa;
      if (a === 'train') { const go = $('#go-today'); if (go) go.click(); else if (!isPro() && due) openPaywall('training'); }
      else if (a === 'last' && last) openReview(last.id);
      else if (a === 'dna') setView('dna');
      else if (a === 'scout') setView('scout');
      else if (a === 'trophies') setView('trophies');
      else if (a === 'import') openImport();
    };
  });
  renderGoal();
}

function renderTrophies() {
  const list = badges();
  const got = list.filter((b) => b.done).length;
  $('#trophies').innerHTML = `<div class="tro-sum"><b>${got}</b><span>of ${list.length} trophies unlocked · ${xpOf()} XP</span></div>
    <div class="tro-grid">${list.map((b) => `<div class="tro${b.done ? ' done' : ''}">
      <div class="tro-ic">${glyph(b.icon)}</div><b>${b.title}</b><span>${b.desc}</span>
      ${b.done ? '<em>Unlocked</em>' : `<div class="tro-bar"><i style="width:${(b.value / b.target) * 100}%"></i></div><small>${b.value} / ${b.target}</small>`}</div>`).join('')}</div>`;
}

/* New trophies: a small celebration */
async function celebrate() {
  if (!hasExt) return;
  let seen = [];
  try { seen = (await chrome.storage.local.get('badgesSeen')).badgesSeen || null; } catch (e) { return; }
  const done = badges().filter((b) => b.done);
  if (seen === null) { chrome.storage.local.set({ badgesSeen: done.map((b) => b.id) }).catch(() => {}); return; }
  const fresh = done.filter((b) => !seen.includes(b.id));
  if (!fresh.length) return;
  chrome.storage.local.set({ badgesSeen: done.map((b) => b.id) }).catch(() => {});
  fresh.slice(0, 3).forEach((b, k) => setTimeout(() => {
    const t = document.createElement('div');
    t.className = 'unlock';
    t.innerHTML = `<div class="tro-ic">${glyph(b.icon)}</div><div><span>Trophy unlocked</span><b>${b.title}</b><small>+50 XP</small></div>${'<i></i>'.repeat(14)}`;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('out'), 4200);
    setTimeout(() => t.remove(), 4800);
  }, k * 900));
}

/* ================= Rating goal and forecast (Pro) ================= */
let goal = null;
let rate = {};
function renderGoal() {
  const el = $('#goal');
  const kinds = {};
  all.forEach((x) => { const k = tcKind(x.tc); if (k && x.elo) kinds[k] = (kinds[k] || 0) + 1; });
  const kind = (goal && goal.kind) || Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a])[0];
  const rated = all.filter((x) => x.elo && tcKind(x.tc) === kind).slice(-40);
  const cur = rated.length ? rated[rated.length - 1].elo : null;
  const head = `<div class="goal-h"><h3>Your goal ${proTag}</h3>${goal ? '<button class="pro-link" data-goal="edit">Change</button>' : ''}</div>`;
  if (!goal || goal.edit) {
    el.innerHTML = `${head}<p class="mut small">Set a target rating and see when you'll get there at your current pace.</p>
      <div class="goal-form"><select id="goal-kind">${Object.keys(kinds).map((k) => `<option value="${k}"${k === kind ? ' selected' : ''}>${cap1(k)}</option>`).join('') || '<option value="blitz">Blitz</option>'}</select>
      <input id="goal-r" type="number" min="100" max="3500" step="50" value="${goal ? goal.rating : cur ? Math.ceil((cur + 100) / 50) * 50 : 1200}"><button class="primary" data-goal="save">Set goal</button></div>`;
  } else {
    const start = goal.start || cur;
    const prog = cur && goal.rating > start ? Math.max(0, Math.min(100, ((cur - start) / (goal.rating - start)) * 100)) : cur >= goal.rating ? 100 : 0;
    // Linear trend over the recent rated games, per day
    let eta = '';
    if (cur != null && cur >= goal.rating) eta = '<b class="ok">Goal reached. Set a new one!</b>';
    else if (rated.length >= 5) {
      const t0 = rated[0].ts;
      const xs = rated.map((x) => (x.ts - t0) / DAY);
      const ys = rated.map((x) => x.elo);
      const mx = avg(xs);
      const my = avg(ys);
      const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
      const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0) || 1;
      const slope = num / den;
      if (slope > 0.3) {
        const days = Math.ceil((goal.rating - cur) / slope);
        const d = new Date(Date.now() + days * DAY);
        eta = `At your current pace (+${slope.toFixed(1)} a day), you'll reach <b>${goal.rating}</b> around <b>${d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</b>.`;
      } else eta = 'Your rating is flat right now. Clear today\'s training to get it moving.';
    } else eta = 'Play a few more rated games to get a forecast.';
    el.innerHTML = `${head}<div class="goal-row"><div><span class="mut small">${cap1(goal.kind)} now</span><b>${cur || '–'}</b></div><div class="goal-bar"><i style="width:${prog}%"></i></div><div class="r"><span class="mut small">Goal</span><b class="gold">${goal.rating}</b></div></div><p class="goal-eta">${eta}</p>`;
  }
  el.querySelectorAll('[data-goal]').forEach((b) => {
    b.onclick = async () => {
      if (b.dataset.goal === 'edit') { goal = { ...goal, edit: true }; renderGoal(); return; }
      const k = $('#goal-kind').value;
      const r = +$('#goal-r').value;
      if (!r) return;
      const now = all.filter((x) => x.elo && tcKind(x.tc) === k).pop();
      goal = { kind: k, rating: r, start: now ? now.elo : null, set: Date.now() };
      if (hasExt) chrome.storage.local.set({ goal }).catch(() => {});
      renderGoal();
    };
  });
  lockSection(el, 'goal');
}

/* ================= Opponent scouting (Pro, uses chess.com's public API) ================= */
function openingFromGame(g) {
  const u = g.eco || ((g.pgn || '').match(/\[ECOUrl "([^"]+)"\]/) || [])[1] || '';
  const name = decodeURIComponent(u.split('/').pop() || '').split('...')[0].replace(/-/g, ' ').replace(/\s*\d.*$/, '').trim();
  return name ? name.split(' ').slice(0, 4).join(' ') : 'Other';
}
async function scout(user) {
  const out = $('#scout-out');
  out.innerHTML = '<p class="mut">Reading their recent games…</p>';
  let games = [];
  try {
    const arch = (await getJSON(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`)).archives || [];
    for (let k = arch.length - 1; k >= 0 && k >= arch.length - 3 && games.length < 80; k--) games = games.concat(((await getJSON(arch[k])).games || []).reverse());
  } catch (e) {
    out.innerHTML = `<p class="bad">${e.message === 'notfound' ? 'No chess.com player with this username.' : 'Could not reach chess.com. Try again.'}</p>`;
    return;
  }
  games = games.filter((g) => g.rules === 'chess').slice(0, 80);
  if (!games.length) { out.innerHTML = '<p class="mut">No recent games for this player.</p>'; return; }
  const u = user.toLowerCase();
  const me = (g) => (String(g.white.username).toLowerCase() === u ? 'w' : 'b');
  const res = (g) => { const r = (me(g) === 'w' ? g.white : g.black).result; return r === 'win' ? 'win' : ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(r) ? 'draw' : 'loss'; };
  const rec = games.map((g) => ({ g, me: me(g), result: res(g), op: openingFromGame(g), kind: g.time_class, how: (me(g) === 'w' ? g.white : g.black).result }));
  const latest = {};
  rec.forEach((r) => { if (!latest[r.kind]) latest[r.kind] = (r.me === 'w' ? r.g.white : r.g.black).rating; });
  const form = rec.slice(0, 10);
  const group = (color) => {
    const m = new Map();
    rec.filter((r) => r.me === color).forEach((r) => { if (!m.has(r.op)) m.set(r.op, []); m.get(r.op).push(r); });
    return [...m.entries()].map(([name, list]) => ({ name, list, s: scoreOf(list) })).sort((a, b) => b.list.length - a.list.length).slice(0, 5);
  };
  const losses = rec.filter((r) => r.result === 'loss');
  const timeLoss = losses.filter((r) => r.how === 'timeout').length;
  const tips = [];
  const asW = group('w');
  const asB = group('b');
  const weakB = asB.filter((o) => o.list.length >= 3).sort((a, b) => a.s - b.s)[0];
  const weakW = asW.filter((o) => o.list.length >= 3).sort((a, b) => a.s - b.s)[0];
  if (weakB && weakB.s < 50) tips.push(`With Black, they struggle in the <b>${esc(weakB.name)}</b> (${pct(weakB.s)} in ${weakB.list.length} games). Aim for it when you have White.`);
  if (weakW && weakW.s < 50) tips.push(`With White, the <b>${esc(weakW.name)}</b> doesn't go well for them (${pct(weakW.s)}).`);
  if (asW[0]) tips.push(`Expect <b>${esc(asW[0].name)}</b> when they have White: they play it in ${asW[0].list.length} of their last ${rec.filter((r) => r.me === 'w').length} White games.`);
  if (losses.length >= 4 && timeLoss / losses.length >= 0.3) tips.push(`<b>${Math.round((timeLoss / losses.length) * 100)}%</b> of their losses are on time. Keep the position complex and the clock running.`);
  const f5 = scoreOf(rec.slice(0, 5));
  if (f5 != null && f5 <= 30) tips.push('They are on a bad run right now. Stay solid and let them push.');
  if (f5 != null && f5 >= 80) tips.push('They are in great form. Don\'t take risks early.');
  const opRows = (list) => list.map((o) => { const x = wdl(o.list); return `<div class="op-row" data-tip="${esc(tipFor(o.list))}"><div class="op-t"><span class="op-n">${esc(o.name)}</span></div><div class="op-m"><span class="wdl"><i class="w" style="flex:${x.w}"></i><i class="d" style="flex:${x.d}"></i><i class="l" style="flex:${x.l}"></i></span><b>${pct(o.s)}</b><small>${plural(o.list.length, 'game')}</small></div></div>`; }).join('') || '<p class="mut small">No games.</p>';
  out.innerHTML = `
    <div class="sc-head">
      <div><span class="mut small">Player</span><b>${esc(games[0][me(games[0]) === 'w' ? 'white' : 'black'].username)}</b></div>
      ${Object.entries(latest).map(([k, r]) => `<div><span class="mut small">${cap1(k)}</span><b>${r}</b></div>`).join('')}
      <div><span class="mut small">Last 10 games</span><div class="form">${form.map((r) => `<i class="f-${r.result}" title="${RES[r.result]} · ${esc(r.op)}">${r.result === 'win' ? 'W' : r.result === 'loss' ? 'L' : 'D'}</i>`).join('')}</div></div>
    </div>
    <div id="scout-pro">
      <div class="ins-block lead-tips"><div class="ib-h"><h2>How to beat them ${proTag}</h2><span class="mut">From their last ${rec.length} games</span></div>
        ${tips.length ? `<ul class="tips">${tips.map((t) => `<li>${t}</li>`).join('')}</ul>` : '<p class="mut small">No clear weakness in their recent games.</p>'}</div>
      <div class="rep-cols ins-block"><div><h3>${side('w')} Their openings with White</h3>${opRows(asW)}</div><div><h3>${side('b')} Their openings with Black</h3>${opRows(asB)}</div></div>
    </div>`;
  lockSection($('#scout-pro'), 'scout', 'How to beat this player');
}

/* ---------------- Page ---------------- */
let view = 'coach';
function setView(v) {
  view = v;
  document.querySelectorAll('#ptabs [data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  ['coach', 'insights', 'dna', 'tree', 'scout', 'trophies', 'games'].forEach((k) => { $('#v-' + k).hidden = k !== v; });
  window.scrollTo(0, 0);
  render();
}
function render() {
  $('#empty').hidden = all.length > 0;
  $('#main-view').hidden = all.length === 0 || !!tr;
  if (!all.length || tr) return;
  const { recent, before } = selection();
  if (!recent.length) { $('#plan').innerHTML = '<p class="mut">No games for this time control yet.</p>'; return; }
  if (view === 'coach') { renderHome(recent); renderWeekly(all.filter((g) => !$('#tc').value || tcKind(g.tc) === $('#tc').value)); renderPlan(recent); renderToday(recent); renderRepeats(recent); }
  else if (view === 'insights') renderInsights(recent, before);
  else if (view === 'dna') renderDNA(recent);
  else if (view === 'tree') { renderLessons(recent); renderTree(recent); }
  else if (view === 'trophies') renderTrophies();
  else if (view === 'scout') { /* the form drives this view */ }
  else renderGames(recent);
}

async function load() {
  let h = {};
  if (hasExt) {
    try {
      const got = await chrome.storage.local.get(['history', 'srs', 'usage', 'streak', 'goal', 'rate', 'lessons']);
      lessons = got.lessons || {};
      goal = got.goal || null;
      rate = got.rate || {};
      h = got.history || {};
      srs = got.srs || {};
      usage = got.usage || usage;
      streak = got.streak || streak;
    } catch (x) { h = {}; }
  }
  all = Object.values(h).filter((x) => x && typeof x.acc === 'number').sort((a, b) => a.ts - b.ts);
  const names = {};
  all.forEach((x) => { if (x.name) names[x.name] = (names[x.name] || 0) + 1; });
  const who = Object.keys(names).sort((a, b) => names[b] - names[a])[0];
  $('#who').textContent = who || '';
  $('#hello').textContent = who ? `${who}, here's what to work on` : 'What to work on';
  render();
  celebrate();
}

$('#scout-form').onsubmit = (e) => {
  e.preventDefault();
  const u = $('#scout-user').value.trim();
  if (/^[A-Za-z0-9_-]{2,40}$/.test(u)) scout(u);
};

$('#range').onchange = render;
$('#tc').onchange = render;
document.querySelectorAll('#ptabs [data-v]').forEach((b) => { b.onclick = () => setView(b.dataset.v); });
window.addEventListener('resize', () => { if (all.length && !tr && view === 'insights') render(); });
document.addEventListener('click', (e) => {
  const t = e.target.closest('#games tr[data-id]');
  if (t) openReview(t.dataset.id);
});
// Hover details on every row that has data-tip
document.addEventListener('mousemove', (e) => {
  const el = e.target.closest('[data-tip]');
  const tip = $('#tip');
  if (!el) { if (tip.dataset.mode === 'row') { tip.hidden = true; tip.dataset.mode = ''; } return; }
  tip.dataset.mode = 'row';
  tip.hidden = false;
  tip.innerHTML = `<div class="t2"><span>${esc(el.dataset.tip)}</span></div>`;
  placeTip(e);
});
document.addEventListener('keydown', (e) => { if (tr && e.key === 'Escape') stopTraining(); });
$('#clear').onclick = async () => {
  if (!confirm('Delete the history of all reviewed games and your training progress? This cannot be undone.')) return;
  if (hasExt) await chrome.storage.local.remove(['history', 'srs']);
  all = []; srs = {};
  render();
};

/* ---------------- Import past games from chess.com (public API) ---------------- */
let imp = null;
async function getJSON(url) {
  const r = await fetch(url);
  if (r.status === 404) throw new Error('notfound');
  if (!r.ok) throw new Error('http');
  return r.json();
}
async function findGames(user, n, kind, known) {
  const arch = (await getJSON(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`)).archives || [];
  const out = [];
  for (let k = arch.length - 1, months = 0; k >= 0 && out.length < n && months < 72 && imp && !imp.stop; k--, months++) {
    const games = ((await getJSON(arch[k])).games || []).sort((a, b) => b.end_time - a.end_time);
    for (const g of games) {
      if (out.length >= n) break;
      if (g.rules !== 'chess' || !g.pgn || (kind && g.time_class !== kind)) continue;
      const id = (String(g.url).match(/\/game\/(?:live|daily)\/(\d+)/) || [])[1];
      if (!id || known.has(id)) continue;
      const me = String(g.white && g.white.username).toLowerCase() === user.toLowerCase() ? 'w' : 'b';
      out.push({ id, pgn: g.pgn, me, opp: me === 'w' ? g.black.username : g.white.username, kind: g.time_class, end: g.end_time * 1000 });
    }
  }
  return out;
}
function analyzeInFrame(g, user) {
  return new Promise((resolve) => {
    const key = 'game_' + g.id;
    let done = false;
    let t = null;
    const on = (e) => { if (e.origin === location.origin && e.data && e.data.source === 'ca-batch') finish(!!e.data.ok); };
    const finish = (ok) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', on);
      clearTimeout(t);
      chrome.storage.local.remove(key).catch(() => {});
      resolve(ok);
    };
    imp.cancel = () => finish(false);
    chrome.storage.local.set({ [key]: { id: g.id, pgn: g.pgn, bottomColor: g.me, username: user, ts: Date.now() } }).then(() => {
      if (done) return;
      t = setTimeout(() => finish(false), 180000);
      window.addEventListener('message', on);
      $('#imp-frame').src = `review.html?g=${encodeURIComponent(g.id)}&batch=1`;
    }, () => finish(false));
  });
}
async function runImport() {
  const user = $('#imp-user').value.trim();
  if (!isPro() && +$('#imp-n').value > CONFIG.FREE_IMPORT_MAX) { $('#imp').close(); openPaywall('import'); return; }
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(user)) { $('#imp-err').textContent = 'Enter your chess.com username.'; return; }
  $('#imp-err').textContent = '';
  imp = { stop: false, cancel: null };
  $('#imp-form').hidden = true;
  $('#imp-run').hidden = false;
  $('#imp-title').textContent = 'Finding your games…';
  $('#imp-fill').style.width = '0%';
  $('#imp-status').textContent = '';
  $('#imp-stop').textContent = 'Stop';
  chrome.storage.local.set({ username: user }).catch(() => {});
  let list;
  try {
    list = await findGames(user, +$('#imp-n').value, $('#imp-kind').value, new Set(all.map((x) => String(x.id))));
  } catch (e) {
    $('#imp-form').hidden = false;
    $('#imp-run').hidden = true;
    $('#imp-err').textContent = e.message === 'notfound' ? 'No chess.com player with this username.' : 'Could not reach chess.com. Check your connection and try again.';
    imp = null;
    return;
  }
  if (!imp) return;
  if (!list.length) {
    $('#imp-title').textContent = 'Nothing new to import';
    $('#imp-status').textContent = 'Your recent games are already in your history.';
    $('#imp-stop').textContent = 'Close';
    imp = null;
    return;
  }
  let ok = 0;
  for (let k = 0; k < list.length && imp && !imp.stop; k++) {
    const g = list[k];
    $('#imp-title').textContent = `Analyzing game ${k + 1} of ${list.length}`;
    $('#imp-status').innerHTML = `${side(g.me)} vs ${esc(g.opp)} · ${esc(g.kind)} · ${fmtDate(g.end)}`;
    $('#imp-fill').style.width = `${(k / list.length) * 100}%`;
    if (await analyzeInFrame(g, user)) ok++;
    if (k % 5 === 4) await load();   // training recommendations fill in while the import runs
  }
  const stopped = !imp || imp.stop;
  $('#imp-frame').src = 'about:blank';
  $('#imp-fill').style.width = '100%';
  $('#imp-title').textContent = stopped ? 'Import stopped' : 'Import finished';
  $('#imp-status').textContent = `${plural(ok, 'game')} added to your history.`;
  $('#imp-stop').textContent = 'See my progress';
  imp = null;
  await load();
}
async function openImport() {
  let u = '';
  if (hasExt) { try { u = (await chrome.storage.local.get('username')).username || ''; } catch (e) { u = ''; } }
  if (!u) u = $('#who').textContent || '';
  $('#imp-user').value = u;
  $('#imp-form').hidden = false;
  $('#imp-run').hidden = true;
  $('#imp-err').textContent = '';
  $('#imp').showModal();
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-import]')) openImport(); });
$('#imp-cancel').onclick = () => $('#imp').close();
$('#imp-go').onclick = runImport;
$('#imp-user').addEventListener('keydown', (e) => { if (e.key === 'Enter') runImport(); });
$('#imp-stop').onclick = () => {
  if (imp) { imp.stop = true; if (imp.cancel) imp.cancel(); $('#imp-title').textContent = 'Stopping…'; return; }
  $('#imp').close();
};
$('#imp').addEventListener('cancel', (e) => { if (imp) e.preventDefault(); });

document.addEventListener('click', (e) => {
  const p = e.target.closest('[data-pay]');
  if (p) { e.preventDefault(); openPaywall(p.dataset.pay); }
});
onProChange(() => { updateProButton(); if (!tr) render(); });
applyTheme();
loadPro().then(async () => {
  updateProButton();
  await load();
  const v = location.hash.slice(1);
  if (['coach', 'insights', 'dna', 'tree', 'scout', 'trophies', 'games'].includes(v) && all.length) setView(v);
  if (v === 'train' && all.length) { setView('coach'); const go = $('#go-today'); if (go) go.click(); }
  if (v === 'pro') openPaywall();
  if (v === 'welcome' && !all.length) setTimeout(openImport, 900);
  await initNews($('#news-btn'), (view) => { if (all.length) setView(view); });
  nudge();
});

