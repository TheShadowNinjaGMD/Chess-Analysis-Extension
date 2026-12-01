import { Chess } from './lib/chess.js';
import { decodeTcn } from './tcn.js';
import { EnginePool, poolSize, terminalEval, linesToEval, toEval, evalKey } from './core.js';
import { loadPro, isPro, openPaywall, onProChange, hasLicense, trialActive, trialDaysLeft, nudge } from './pro.js';
import { initNews } from './news.js';
import { openShare } from './share.js';
import { gambit, moodForMove } from './mascot.js';

const $ = (s) => document.querySelector(s);
const hasExt = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

const CLASSES = {
  brilliant: { label: 'Brilliant', sym: '!!', color: '#26c2a3' },
  great: { label: 'Great', sym: '!', color: '#749bbf' },
  best: { label: 'Best', sym: '★', color: '#81b64c' },
  excellent: { label: 'Excellent', sym: '✓', color: '#81b64c' },
  good: { label: 'Good', sym: '+', color: '#95b776' },
  book: { label: 'Book', sym: 'B', color: '#d5a47d' },
  inaccuracy: { label: 'Inaccuracy', sym: '?!', color: '#f7c631' },
  miss: { label: 'Miss', sym: '×', color: '#ff7769' },
  mistake: { label: 'Mistake', sym: '?', color: '#ffa459' },
  blunder: { label: 'Blunder', sym: '??', color: '#fa412d' },
};
const Q = (x, sc) => `<g transform="translate(${x} 0) scale(${sc})" transform-origin="10 10"><path d="M7.1 7.4a2.9 2.9 0 1 1 4.2 2.6c-.9.45-1.3 1-1.3 1.9v.6" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="15.4" r="1.35" fill="#fff"/></g>`;
const X = (x, sc) => `<g transform="translate(${x} 0) scale(${sc})" transform-origin="10 10"><path d="M10 4.6v7.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="10" cy="15.4" r="1.4" fill="#fff"/></g>`;
const ICONS = {
  brilliant: X(-3, 1) + X(3, 1),
  great: X(0, 1),
  best: '<path d="M10 3.6l1.95 4.1 4.45.55-3.27 3.08.83 4.42L10 13.6l-3.96 2.15.83-4.42L3.6 8.25l4.45-.55z" fill="#fff"/>',
  excellent: '<path d="M5.4 10.4l3 3 6.2-6.6" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
  good: '<path d="M10 5.6v8.8M5.6 10h8.8" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>',
  book: '<path d="M10 6.4c-1.6-1-3.5-1.3-5.4-1.1v8.6c1.9-.2 3.8.1 5.4 1.1 1.6-1 3.5-1.3 5.4-1.1V5.3c-1.9-.2-3.8.1-5.4 1.1zM10 6.4v8.6" fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/>',
  inaccuracy: Q(-2.6, .86) + X(3.6, .86),
  miss: '<path d="M6.3 6.3l7.4 7.4M13.7 6.3l-7.4 7.4" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>',
  mistake: Q(0, 1),
  blunder: Q(-2.9, .86) + Q(2.9, .86),
};
const ORDER = Object.keys(CLASSES);
const KEY_CLS = ['blunder', 'brilliant', 'miss', 'mistake', 'great'];
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const UN = { p: 'a pawn', n: 'a knight', b: 'a bishop', r: 'a rook', q: 'the queen' };
const LE = { p: 'the pawn', n: 'the knight', b: 'the bishop', r: 'the rook', q: 'the queen', k: 'the king' };
const DE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const RING_C = 213.63;
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1"/></svg>';

let game = null; // { headers, moves, positions, orientation }
let evals = []; // par position, point de vue des Blancs
let marks = []; // par coup : { cls, loss, acc, bestSan }
let cur = 0;
let flip = false;
let runId = 0;
let openings = null;
let engine = null;
let analysing = false;
let tab = 'bilan';
let playTimer = null;
let soundOn = localStorage.getItem('sound') !== '0';
let actx = null;
let me = 'w';          // the side of the person using the extension
let clocks = null;     // seconds spent on each move, when the game has clock data
let practice = null;   // "practice your mistakes" session
let override = null;   // board shown instead of the game position (practice, exploration)
let sel = null;        // selected square (click or drag)
let explore = null;    // free exploration: moves the user plays on the board
let engQ = Promise.resolve();
let ask = null;   // Gambit's answer to a question about the current move
// Batch mode: the progress page analyzes past games in a hidden frame, one after the other.
const BATCH = new URLSearchParams(location.search).get('batch') === '1';
const batchDone = (ok) => { if (BATCH && parent !== window) parent.postMessage({ source: 'ca-batch', ok, id: game && game.srcId }, location.origin); };
const opp = () => (me === 'w' ? 'b' : 'w');
const isMine = (i) => game.moves[i].color === me;
const BAD = ['inaccuracy', 'miss', 'mistake', 'blunder'];

const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');

function sim(fen, uci) {
  if (!uci) return null;
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch (e) { return null; }
}

function pvSan(fen, pv, max) {
  const out = [];
  try {
    const c = new Chess(fen);
    for (const u of (pv || []).slice(0, max)) {
      const no = c.moveNumber();
      const white = c.turn() === 'w';
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      out.push((white ? no + '. ' : out.length ? '' : no + '... ') + m.san);
    }
  } catch (e) { /* ligne tronquée */ }
  return out.join(' ');
}

// La pièce jouée est-elle laissée en prise (sacrifice apparent) ?
function isSacrifice(mv) {
  const c = new Chess(mv.after);
  const piece = c.get(mv.to);
  if (!piece || piece.type === 'p' || piece.type === 'k') return false;
  const gained = mv.captured ? VAL[mv.captured] : 0;
  if (VAL[piece.type] - gained < 2) return false;
  const caps = c.moves({ verbose: true }).filter((m) => m.to === mv.to);
  if (!caps.length) return false;
  const minAtt = Math.min(...caps.map((m) => VAL[m.piece]));
  const defended = c.attackers(mv.to, mv.color).length > 0;
  return !defended || minAtt < VAL[piece.type];
}

function classify(i) {
  const mv = game.moves[i];
  const before = evals[i];
  const after = evals[i + 1];
  const white = mv.color === 'w';
  const wb = white ? before.win : 100 - before.win;
  const wa = white ? after.win : 100 - after.win;
  const loss = Math.max(0, wb - wa);
  const uci = mv.from + mv.to + (mv.promotion || '');
  const isBest = before.best === uci;
  const prev = i > 0 ? marks[i - 1] : null;
  const bm = isBest ? mv : sim(mv.before, before.best);
  const out = { loss, wb, wa, bestSan: bm ? bm.san : null };

  let cls;
  if (openings && i < 40 && openings[epd(mv.after)]) {
    cls = 'book';
    out.opening = openings[epd(mv.after)];
  } else if (isBest || loss < 0.5) {
    cls = 'best';
    const second = before.second;
    const w2 = second ? (white ? second.win : 100 - second.win) : null;
    const recapture = i > 0 && mv.captured && game.moves[i - 1].captured && game.moves[i - 1].to === mv.to;
    if (wa >= 45 && wb <= 97 && isSacrifice(mv)) cls = 'brilliant';
    else if (w2 !== null && !recapture && wb - w2 >= 15 && w2 <= 80 && wa >= 35) cls = 'great';
  } else if (loss < 2) cls = 'excellent';
  else if (loss < 5) cls = 'good';
  else if (loss < 10) cls = 'inaccuracy';
  else if (loss < 20) cls = 'mistake';
  else cls = 'blunder';

  if ((cls === 'mistake' || cls === 'blunder') && prev && ['mistake', 'blunder', 'miss'].includes(prev.cls) && wa >= 40) {
    cls = 'miss';
  }
  out.cls = cls;
  out.acc = ['book', 'best', 'brilliant', 'great'].includes(cls)
    ? 100
    : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  return out;
}

function accOf(list) {
  if (!list.length) return null;
  const mean = list.reduce((x, y) => x + y, 0) / list.length;
  const harm = list.length / list.reduce((x, y) => x + 1 / Math.max(y, 1), 0);
  return (mean + harm) / 2;
}

function accuracy(color, phase) {
  const a = [];
  game.moves.forEach((m, i) => {
    if (m.color === color && marks[i] && (!phase || phaseOf(i) === phase)) a.push(marks[i].acc);
  });
  return accOf(a);
}

function phaseOf(i) {
  if (i < 20) return 'o';
  let mat = 0;
  for (const ch of game.moves[i].before.split(' ')[0].toLowerCase()) if ('nbrq'.includes(ch)) mat += VAL[ch];
  return mat <= 26 ? 'e' : 'm';
}

function classifyAll() {
  for (let i = 0; i < game.moves.length; i++) {
    if (!evals[i] || !evals[i + 1]) break;
    marks[i] = classify(i);
  }
}

function progress(done, total, label) {
  const pct = total ? done / total : 1;
  $('#loader-fg').style.strokeDashoffset = RING_C * (1 - pct);
  $('#loader-pct').textContent = Math.round(pct * 100) + '%';
  $('#loader-txt').textContent = label;
}

async function analyse() {
  const my = ++runId;
  const alive = () => my === runId;
  const depth = +$('#depth').value;
  const n = game.positions.length;
  evals = new Array(n);
  marks = new Array(n - 1);
  if (!engine) engine = new EnginePool(poolSize(6), 16);
  engine.stop();
  analysing = true;
  stopPlay();
  setTab('bilan');
  progress(0, 1, 'Getting ready');
  renderAll();

  const cache = hasExt && chrome.storage.session ? chrome.storage.session : null;
  let cached = {};
  if (cache) { try { cached = await cache.get(game.positions.map((f) => evalKey(depth, f))); } catch (e) { cached = {}; } }
  if (!alive()) return;

  const turns = game.positions.map((f) => f.split(' ')[1]);
  const todo = [];
  for (let i = 0; i < n; i++) {
    const ev = terminalEval(new Chess(game.positions[i])) || cached[evalKey(depth, game.positions[i])];
    if (ev) evals[i] = ev; else todo.push(i);
  }
  classifyAll();
  let done = n - todo.length;
  let lastPaint = 0;
  const paint = (force) => {
    const now = performance.now();
    if (!force && now - lastPaint < 250) return;
    lastPaint = now;
    const had = cur > 0 && !!marks[cur - 1];
    classifyAll();
    renderGraph(); renderMoves(); renderOpening();
    if (cur > 0 && !had && marks[cur - 1]) { renderBoard(); renderCoach(); }
  };
  progress(done, n, `${done} of ${n} positions`);

  // Passe 1 : une ligne par position, tous les moteurs en parallèle.
  await engine.run(todo, async (eng, i) => {
    let ev = cache ? (await cache.get(evalKey(depth, game.positions[i])).catch(() => ({})))[evalKey(depth, game.positions[i])] : null;
    if (!ev) {
      const lines = await eng.analyse(game.positions[i], depth, 1);
      if (!alive()) return;
      ev = linesToEval(lines, turns[i]);
      if (ev && cache) cache.set({ [evalKey(depth, game.positions[i])]: ev }).catch(() => {});
    }
    if (!alive() || !ev) return;
    evals[i] = ev;
    done++;
    progress(done, n, `${done} of ${n} positions, depth ${depth}`);
    paint(false);
  }, alive);
  if (!alive()) return;
  classifyAll();

  // Passe 2 : sur les meilleurs coups joués, on vérifie s'il existait une alternative (coup "très bon").
  const cand = [];
  game.moves.forEach((mv, i) => {
    const mk = marks[i];
    if (!mk || mk.cls !== 'best' || evals[i].second !== undefined || evals[i].terminal) return;
    const recapture = i > 0 && mv.captured && game.moves[i - 1].captured && game.moves[i - 1].to === mv.to;
    if (mk.wb <= 92 && mk.wa >= 35 && !recapture) cand.push(i);
  });
  if (cand.length) {
    progress(1, 1, 'Finishing up');
    await engine.run(cand, async (eng, i) => {
      const lines = await eng.analyse(game.positions[i], Math.min(depth, 11), 2);
      if (!alive()) return;
      evals[i].second = lines[2] ? toEval(lines[2], turns[i]) : null;
      if (cache) cache.set({ [evalKey(depth, game.positions[i])]: evals[i] }).catch(() => {});
    }, alive);
    if (!alive()) return;
    classifyAll();
  }
  analysing = false;
  renderAll();
  saveHistory().then(() => { batchDone(true); if (!BATCH && hasExt) toast('Saved to My progress · +10 XP'); }, () => batchDone(false));
}

/* ---------- Commentaires du coach ---------- */
function coach(i) {
  const mv = game.moves[i];
  const mk = marks[i];
  const before = evals[i];
  const after = evals[i + 1];
  const white = mv.color === 'w';
  const sgn = white ? 1 : -1;
  const pick = (arr) => arr[i % arr.length];
  const mB = before.mate != null ? before.mate * sgn : null;
  const mA = after.mate != null ? after.mate * sgn : null;
  const best = mk.bestSan && mk.bestSan !== mv.san ? mk.bestSan : null;
  const res = { text: '', line: '', lineLabel: '' };
  const bad = ['inaccuracy', 'miss', 'mistake', 'blunder'].includes(mk.cls);

  if (bad) {
    const reply = sim(mv.after, after.best);
    const bm = sim(mv.before, before.best);
    let why;
    if (after.terminal === 'stalemate' && mk.wb > 80) why = 'Stalemate! The game is a draw although the position was winning.';
    else if (mA !== null && mA < 0 && !(mB !== null && mB < 0)) why = `This move allows mate in ${Math.abs(mA)}.`;
    else if (mB !== null && mB > 0 && !(mA !== null && mA > 0)) why = `There was mate in ${mB}, starting with ${best || 'another move'}.`;
    else if (reply && reply.captured) {
      const c = new Chess(mv.after);
      const defended = c.attackers(reply.to, mv.color).length > 0;
      const wins = !defended || VAL[reply.captured] > VAL[reply.piece];
      if (reply.to === mv.to && wins) why = `After ${mv.san}, the reply ${reply.san} wins ${LE[reply.captured]}.`;
      else if (wins) why = `This move leaves ${UN[reply.captured]} hanging: your opponent can reply ${reply.san}.`;
      else why = `The reply ${reply.san} causes real problems.`;
    } else if (reply && reply.san.includes('+')) why = `This move allows ${reply.san}, a very annoying check.`;
    else if (bm && bm.captured && best) why = `You could have taken ${UN[bm.captured]} with ${best}.`;
    else if (mk.cls === 'miss') why = 'Your opponent had just made a mistake, but this move doesn\'t punish it.';
    else why = pick(['This move releases the pressure.', 'This move damages your position.', 'There was something much better.']);
    if (best && !why.includes(best)) why += ` ${pick(['Better was', 'The engine prefers', 'The move was'])} ${best}.`;
    res.text = mv.color === me ? why : theirs(why);
    if (before.pv && before.pv.length) { res.lineLabel = 'Best line'; res.line = pvSan(mv.before, before.pv, 6); }
    res.evalShift = `${before.text} → ${after.text}`;
    return res;
  }

  let t;
  if (mk.cls === 'book') t = 'Book move.' + (mk.opening ? ` Opening: ${mk.opening}.` : '');
  else if (after.terminal === 'mate') t = 'Checkmate! The game ends here.';
  else if (mk.cls === 'brilliant') {
    const p = new Chess(mv.after).get(mv.to);
    t = `A ${p ? DE[p.type] + ' ' : ''}sacrifice that works: taking the gift would cost more than declining it.`;
  } else if (mk.cls === 'great') {
    t = mk.wb < 62
      ? 'The only move that holds the position. Everything else lost ground.'
      : 'The only move that keeps the advantage. Well found.';
  } else if (mk.cls === 'best') {
    if (mA !== null && mA > 0) t = `Best move: forced mate in ${mA}.`;
    else if (mv.promotion) t = 'Promotion! That\'s the best move.';
    else if (mv.san.startsWith('O-O')) t = 'Castling, and the best move: the king gets safe and the rook comes into play.';
    else if (mv.captured && i > 0 && game.moves[i - 1].captured && game.moves[i - 1].to === mv.to) t = 'The recapture was necessary. Best move.';
    else if (mv.captured) t = `Best move: it takes ${LE[mv.captured]} on ${mv.to}.`;
    else if (mv.san.includes('+')) t = 'Best move, with check.';
    else if (i < 20 && 'nb'.includes(mv.piece) && /[18]/.test(mv.from[1])) t = 'Best move: one more piece in play.';
    else if (i < 12 && mv.piece === 'p' && 'de'.includes(mv.to[0])) t = 'Best move: the pawn takes the center.';
    else t = pick(['The best move in the position.', 'Exactly what the position called for.', 'The engine\'s top choice.']);
  } else if (mk.cls === 'excellent') t = 'Excellent move.' + (best ? ` ${best} was only slightly more accurate.` : '');
  else t = 'Good move.' + (best ? ` ${best} was a bit stronger.` : '');
  res.text = t;
  if (after.pv && after.pv.length && !after.terminal) { res.lineLabel = 'Expected line'; res.line = pvSan(mv.after, after.pv, 5); }
  return res;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Same sentences, seen from the other side of the board (the opponent's moves).
function theirs(t) {
  return t.replace(/your opponent can reply/g, 'you can reply')
    .replace(/Your opponent had just made a mistake, but this move doesn't punish it\./, 'You had just made a mistake, and your opponent didn\'t punish it.')
    .replace(/You could have taken/g, 'They could have taken')
    .replace(/your position/g, 'their position');
}

/* ---------- Sons ---------- */
function tick(capture) {
  if (!soundOn) return;
  try {
    actx = actx || new AudioContext();
    const t = actx.currentTime;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(capture ? 190 : 330, t);
    o.frequency.exponentialRampToValueAtTime(capture ? 70 : 130, t + 0.07);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + 0.11);
  } catch (e) { /* audio indisponible */ }
}

/* ---------- Affichage ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const badge = (cls) => `<span class="badge" style="background-color:${CLASSES[cls].color}" title="${CLASSES[cls].label}"><svg viewBox="0 0 20 20" aria-hidden="true">${ICONS[cls]}</svg></span>`;
const side = (c) => `<i class="side ${c}"></i>`;
const whiteBottom = () => (game.orientation === 'w') !== flip;
const moveNo = (i) => {
  const start = +(game.moves[0].before.split(' ')[5]) || 1;
  const off = game.moves[0].color === 'b' ? 1 : 0;
  return start + Math.floor((i + off) / 2);
};
const moveLabel = (i) => `${moveNo(i)}${game.moves[i].color === 'w' ? '.' : '...'} ${game.moves[i].san}`;

function sqXY(sq) {
  const f = sq.charCodeAt(0) - 97;
  const r = +sq[1];
  return whiteBottom() ? [f, 8 - r] : [7 - f, r - 1];
}

function slide(to, from) {
  const el = document.querySelector(`#board [data-sq="${to}"]`);
  const pc = el && el.querySelector('.pc');
  if (!pc) return;
  const [x1, y1] = sqXY(from);
  const [x2, y2] = sqXY(to);
  el.style.zIndex = 5;
  pc.style.transition = 'none';
  pc.style.transform = `translate(${((x1 - x2) * 100) / 0.96}%, ${((y1 - y2) * 100) / 0.96}%)`;
  pc.getBoundingClientRect();
  pc.style.transition = $('.board-box').classList.contains('fast') ? 'none' : 'transform .13s cubic-bezier(.2,.8,.2,1)';
  pc.style.transform = '';
}

function animateMove(mv, forward) {
  const rank = mv.from[1];
  const rook = mv.san.startsWith('O-O-O') ? ['a' + rank, 'd' + rank] : mv.san.startsWith('O-O') ? ['h' + rank, 'f' + rank] : null;
  if (forward) {
    slide(mv.to, mv.from);
    if (rook) slide(rook[1], rook[0]);
  } else {
    slide(mv.from, mv.to);
    if (rook) slide(rook[0], rook[1]);
  }
}

function renderBoard(prev) {
  const c = new Chess(override ? override.fen : game.positions[cur]);
  const mv = override ? override.last : cur > 0 ? game.moves[cur - 1] : null;
  const mk = override ? (override.cls ? { cls: override.cls } : null) : cur > 0 ? marks[cur - 1] : null;
  const targets = sel ? c.moves({ square: sel, verbose: true }).map((m) => m.to) : [];
  const col = mk ? CLASSES[mk.cls].color : override ? '#9DB0C9' : '#F5C451';
  const wbot = whiteBottom();
  let h = '';
  for (let dr = 0; dr < 8; dr++) {
    for (let dc = 0; dc < 8; dc++) {
      const f = wbot ? dc : 7 - dc;
      const r = wbot ? 8 - dr : dr + 1;
      const sq = 'abcdefgh'[f] + r;
      const p = c.get(sq);
      const isTo = mv && mv.to === sq;
      const fx = isTo && mk && ['brilliant', 'great', 'blunder'].includes(mk.cls) ? ` fx-${mk.cls}` : '';
      h += `<div class="sq ${(f + r) % 2 ? 'd' : 'l'}${fx}" data-sq="${sq}" style="--fx:${col}">`;
      if (mv && (mv.from === sq || isTo)) h += `<div class="hl" style="background:${col}"></div>`;
      if (dc === 0) h += `<span class="co r">${r}</span>`;
      if (dr === 7) h += `<span class="co f">${'abcdefgh'[f]}</span>`;
      if (sq === sel) h += '<div class="selhl"></div>';
      if (p) h += `<div class="pc ${p.color}${p.type}"></div>`;
      if (targets.includes(sq)) h += `<div class="${p ? 'tgt cap' : 'tgt'}"></div>`;
      if (isTo && mk) h += badge(mk.cls);
      h += '</div>';
    }
  }
  $('#board').innerHTML = h;
  if (prev === cur - 1 && mv) { animateMove(mv, true); tick(!!mv.captured); }
  else if (prev === cur + 1 && game.moves[cur]) { animateMove(game.moves[cur], false); tick(false); }

  let svg = '';
  const before = cur > 0 ? evals[cur - 1] : null;
  if (override && override.arrow) {
    const [x1, y1] = sqXY(override.arrow.slice(0, 2));
    const [x2, y2] = sqXY(override.arrow.slice(2, 4));
    const a = Math.atan2(y2 - y1, x2 - x1);
    svg = `<defs><marker id="ah" markerWidth="4" markerHeight="4" refX="1.6" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 Z" fill="#F5C451"/></marker></defs>
      <line x1="${x1 + 0.5}" y1="${y1 + 0.5}" x2="${x2 + 0.5 - Math.cos(a) * 0.3}" y2="${y2 + 0.5 - Math.sin(a) * 0.3}" stroke="#F5C451" stroke-width="0.14" stroke-linecap="round" opacity="0.9" marker-end="url(#ah)"/>`;
  } else if (!override && $('#show-best').checked && mv && mk && before && before.best && !['best', 'brilliant', 'great', 'book'].includes(mk.cls)) {
    const [x1, y1] = sqXY(before.best.slice(0, 2));
    const [x2, y2] = sqXY(before.best.slice(2, 4));
    const a = Math.atan2(y2 - y1, x2 - x1);
    const ex = x2 + 0.5 - Math.cos(a) * 0.3;
    const ey = y2 + 0.5 - Math.sin(a) * 0.3;
    svg = `<defs><marker id="ah" markerWidth="4" markerHeight="4" refX="1.6" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 Z" fill="#F5C451"/></marker></defs>
      <line x1="${x1 + 0.5}" y1="${y1 + 0.5}" x2="${ex}" y2="${ey}" stroke="#F5C451" stroke-width="0.14" stroke-linecap="round" opacity="0.9" marker-end="url(#ah)"/>`;
  }
  if (ask && ask.cur === cur && ask.arrow && !override) {
    const [ax1, ay1] = sqXY(ask.arrow.slice(0, 2));
    const [ax2, ay2] = sqXY(ask.arrow.slice(2, 4));
    const t = Math.atan2(ay2 - ay1, ax2 - ax1);
    svg += `<defs><marker id="ahask" markerWidth="4" markerHeight="4" refX="1.6" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 Z" fill="${ask.color}"/></marker></defs>
      <line x1="${ax1 + 0.5}" y1="${ay1 + 0.5}" x2="${ax2 + 0.5 - Math.cos(t) * 0.3}" y2="${ay2 + 0.5 - Math.sin(t) * 0.3}" stroke="${ask.color}" stroke-width="0.15" stroke-linecap="round" opacity="0.92" marker-end="url(#ahask)"/>`;
  }
  $('#arrows').innerHTML = svg;

  const ev = override ? override.ev || null : evals[cur];
  $('.evalbar').classList.toggle('flip', !wbot);
  $('#board').classList.toggle('playable', !!canMove());
  $('#evalfill').style.height = (ev ? ev.win : 50) + '%';
  $('#evaltxt').textContent = ev ? ev.text.replace(/^[+-](?=\d)/, '') : '';
  renderPlayers();
}

function renderPlayers() {
  const h = game.headers;
  const cnt = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of game.positions[cur].split(' ')[0]) {
    const t = ch.toLowerCase();
    if ('pnbrq'.includes(t)) cnt[ch === t ? 'b' : 'w'][t]++;
  }
  const init = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const score = (c) => Object.keys(init).reduce((s, t) => s + cnt[c][t] * VAL[t], 0);
  const diff = score('w') - score('b');
  const res = (h.Result || '').split('-');
  const mk = (color) => {
    const other = color === 'w' ? 'b' : 'w';
    const name = (color === 'w' ? h.White : h.Black) || (color === 'w' ? 'White' : 'Black');
    const elo = color === 'w' ? h.WhiteElo : h.BlackElo;
    let caps = '';
    for (const t of ['q', 'r', 'b', 'n', 'p']) caps += `<i class="pc ${other}${t}"></i>`.repeat(Math.max(0, init[t] - cnt[other][t]));
    const adv = (color === 'w' ? diff : -diff);
    const r = res.length === 2 ? res[color === 'w' ? 0 : 1] : '';
    return `<span class="av ${color}">${esc(String(name)[0].toUpperCase())}</span>${esc(name)}` +
      (elo ? `<span class="elo">${esc(elo)}</span>` : '') +
      (caps ? `<span class="cap">${caps}</span>` : '') +
      (adv > 0 ? `<span class="adv">+${adv}</span>` : '') +
      (r ? `<span class="res${r === '1' ? ' win' : ''}">${esc(r === '1/2' ? '½' : r)}</span>` : '');
  };
  const wbot = whiteBottom();
  $('#p-top').innerHTML = mk(wbot ? 'b' : 'w');
  $('#p-bot').innerHTML = mk(wbot ? 'w' : 'b');
}

const ELO_PTS = [[30, 200], [50, 450], [60, 700], [70, 1050], [78, 1400], [84, 1750], [89, 2100], [93, 2400], [96, 2700], [99, 3000]];
// Rough "played like" rating from accuracy (interpolated, rounded to 50).
function perfRating(acc) {
  if (acc == null) return null;
  let r = ELO_PTS[0][1];
  for (let k = 1; k < ELO_PTS.length; k++) {
    const [a0, e0] = ELO_PTS[k - 1];
    const [a1, e1] = ELO_PTS[k];
    if (acc >= a0) r = acc >= a1 ? e1 : e0 + ((acc - a0) / (a1 - a0)) * (e1 - e0);
  }
  return Math.round(r / 50) * 50;
}
const fmtT = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)}m ${String(Math.round(sec % 60)).padStart(2, '0')}s` : sec >= 10 ? `${Math.round(sec)}s` : `${sec.toFixed(1)}s`);

const accColor = (a) => (a >= 85 ? '#81b64c' : a >= 70 ? '#f7c631' : a >= 55 ? '#ffa459' : '#fa412d');

function keyMoments() {
  const all = [];
  marks.forEach((m, i) => { if (m && KEY_CLS.includes(m.cls) && isMine(i)) all.push(i); });
  return all;
}

// Gambit announces the result himself: a big title and one short line
function howItEnded(t) {
  t = String(t || '').toLowerCase();
  if (t.includes('checkmate')) return 'by checkmate';
  if (t.includes('time')) return 'on time';
  if (t.includes('resign')) return 'by resignation';
  if (t.includes('abandon')) return 'by abandonment';
  if (t.includes('stalemate')) return 'by stalemate';
  if (t.includes('repetition')) return 'by repetition';
  if (t.includes('agree')) return 'by agreement';
  if (t.includes('insufficient')) return 'by insufficient material';
  return '';
}
function gambitStage(res, mine, term) {
  const bril = (mine.brilliant || 0) + (mine.great || 0);
  const bad = (mine.blunder || 0) + (mine.mistake || 0);
  const how = howItEnded(term);
  let mood = 'think';
  let title = 'Let\'s review';
  let line = 'Step through the game with me.';
  let cls = '';
  if (res === me) {
    mood = bril ? 'proud' : 'happy'; title = 'You won!'; cls = ' win';
    line = bril ? `${how ? `Won ${how}, and` : 'And'} a brilliant move. I saw that!` : bad ? `Won ${how}. ${bad} moment${bad > 1 ? 's' : ''} to look at.` : `Won ${how}. Clean game!`;
  } else if (res && res !== 'd') {
    mood = 'encourage'; title = 'You lost'; cls = ' loss';
    line = bad ? `Lost ${how}. ${bad} moment${bad > 1 ? 's' : ''} decided it, let's fix ${bad > 1 ? 'them' : 'it'}.` : `Lost ${how}. You played well, keep going!`;
  } else if (res === 'd') {
    mood = 'think'; title = 'Draw';
    line = `Draw ${how}. Was there more in it?`;
  }
  return `<div class="gb-stage${cls}">${gambit(mood, 120, 'gb-hero')}<div class="gb-speech"><b>${title}</b><p>${line.replace(/\s+\./g, '.').replace(/\s{2,}/g, ' ')}</p></div></div>`;
}

function renderSummary() {
  $('#share-game').hidden = false;
  const h = game.headers;
  const o = opp();
  const name = (c) => (c === 'w' ? h.White : h.Black) || (c === 'w' ? 'White' : 'Black');
  const counts = { w: {}, b: {} };
  game.moves.forEach((m, i) => { if (marks[i]) counts[m.color][marks[i].cls] = (counts[m.color][marks[i].cls] || 0) + 1; });
  const res = { '1-0': 'w', '0-1': 'b', '1/2-1/2': 'd' }[h.Result];
  const verdict = !res ? 'Game Review' : res === 'd' ? 'Draw' : res === me ? 'You won' : 'You lost';
  const vcls = !res || res === 'd' ? '' : res === me ? ' win' : ' loss';

  const myAcc = accuracy(me) || 0;
  const opAcc = accuracy(o);
  const myPerf = perfRating(accuracy(me));
  const myElo = +(me === 'w' ? h.WhiteElo : h.BlackElo) || 0;
  const delta = myPerf && myElo ? myPerf - myElo : null;

  let rows = '';
  ORDER.forEach((k, idx) => {
    const mine = counts[me][k] || 0;
    const their = counts[o][k] || 0;
    rows += `<tr class="${mine + their ? '' : 'zero'}" style="--i:${idx}"><td class="n" style="color:${CLASSES[k].color}">${mine}</td><td class="lab"><div>${badge(k)}<span>${CLASSES[k].label}</span></div></td><td class="n them">${their}</td></tr>`;
  });
  const ph = (code, label) => {
    const a = accuracy(me, code);
    const t = accuracy(o, code);
    return `<div class="phase"><div class="pt">${label}</div><div class="pv">${a === null ? '<em>–</em>' : `<b style="color:${accColor(a)}">${Math.round(a)}</b>`}</div><div class="po">Opponent ${t === null ? '–' : Math.round(t)}</div></div>`;
  };

  const prio = (i) => KEY_CLS.indexOf(marks[i].cls) * 1000 - marks[i].loss;
  const keys = keyMoments().sort((x, y) => prio(x) - prio(y)).slice(0, 6).sort((x, y) => x - y);
  const keyHtml = keys.map((i) => `<div class="key" data-i="${i + 1}">${badge(marks[i].cls)}<span class="km">${esc(moveLabel(i))}</span><span class="kl" style="color:${CLASSES[marks[i].cls].color}">${CLASSES[marks[i].cls].label}</span><span class="ke">${esc(evals[i + 1].text)}</span></div>`).join('');
  const nBad = practiceList().length;

  // Time management (only when the game has clock data)
  let timeHtml = '';
  if (clocks) {
    const mine = game.moves.map((m, i) => i).filter((i) => isMine(i) && clocks[i] != null);
    if (mine.length) {
      const total = mine.reduce((x, i) => x + clocks[i], 0);
      const long = mine.reduce((x, i) => (clocks[i] > clocks[x] ? i : x), mine[0]);
      const rushed = mine.filter((i) => clocks[i] < 3 && marks[i] && BAD.includes(marks[i].cls)).length;
      timeHtml = `<h3>Your time</h3><div class="tstats">
        <div><span>Average per move</span><b>${fmtT(total / mine.length)}</b></div>
        <div class="tlong" data-i="${long + 1}"><span>Longest think</span><b>${fmtT(clocks[long])}</b><em>${esc(moveLabel(long))}</em></div>
        <div><span>Rushed mistakes</span><b class="${rushed ? 'bad' : ''}">${rushed}</b><em>under 3 s</em></div></div>`;
    }
  }

  $('#summary').innerHTML = `
    ${gambitStage(res, counts[me], h.Termination)}
    <div class="stat3">
      <div class="st-ring"><div class="ring"><svg viewBox="0 0 80 80"><circle class="bg" cx="40" cy="40" r="34"/><circle class="fg" cx="40" cy="40" r="34" stroke="${accColor(myAcc)}" data-acc="${myAcc}"/></svg><div class="num" data-acc="${myAcc}">0</div></div><span>Accuracy</span></div>
      <div class="st"><span>Game rating</span><b class="gold">${myPerf || '–'}</b>${delta !== null ? `<em class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta}</em>` : ''}</div>
      <div class="st"><span>${esc(name(o))}</span><b>${opAcc === null ? '–' : opAcc.toFixed(1)}</b><em class="flat">${opAcc !== null ? `≈ ${perfRating(opAcc)}` : ''}</em></div>
    </div>
    ${nBad ? `<div class="gb-next">${gambit('think', 64)}<div><b>${nBad === 1 ? '1 mistake' : nBad + ' mistakes'} to fix</b><span>Let's replay ${nBad === 1 ? 'it' : 'them'} now. It takes a minute.</span></div><button class="primary" id="start-practice">Train ${nBad === 1 ? 'it' : 'these ' + nBad}</button></div>` : ''}
    <button class="plan-link" id="open-progress">${gambit('think', 32)}<span>Open my training</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
    ${game.fromSite ? '' : `<div class="asme">Playing as <button data-me="w" class="${me === 'w' ? 'on' : ''}">${side('w')}White</button><button data-me="b" class="${me === 'b' ? 'on' : ''}">${side('b')}Black</button></div>`}
    <table class="counts"><tr class="hd"><td class="n">You</td><td></td><td class="n them">Opp.</td></tr>${rows}</table>
    <div class="phases">${ph('o', 'Opening')}${ph('m', 'Middlegame')}${ph('e', 'Endgame')}</div>
    ${timeHtml}
    <div>${keys.length ? '<h3>Your key moments</h3>' + keyHtml : '<div class="clean">No big mistakes in this game. Clean play!</div>'}</div>
    <button class="${nBad ? 'second' : 'primary'}" id="start-review">Review move by move</button>`;

  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.querySelectorAll('#summary .ring .fg').forEach((el) => { el.style.strokeDashoffset = RING_C * (1 - el.dataset.acc / 100); });
    const t0 = performance.now();
    const nums = [...document.querySelectorAll('#summary .ring .num')];
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 1300);
      const e = 1 - Math.pow(1 - k, 3);
      nums.forEach((el) => { el.textContent = (el.dataset.acc * e).toFixed(1); });
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }));
}

// Share card: the best moment of the game, the accuracy and Gambit
function shareGame() {
  if (!game || analysing) { toast('Wait for the analysis to finish.'); return; }
  const h = game.headers;
  const o = opp();
  const counts = {};
  game.moves.forEach((m, i) => { if (marks[i] && m.color === me) counts[marks[i].cls] = (counts[marks[i].cls] || 0) + 1; });
  const pick = ['brilliant', 'great'].map((k) => game.moves.findIndex((m, i) => m.color === me && marks[i] && marks[i].cls === k)).find((i) => i >= 0);
  const res = { '1-0': 'w', '0-1': 'b', '1/2-1/2': 'd' }[h.Result];
  const won = res === me;
  const lost = res && res !== 'd' && res !== me;
  const i = pick !== undefined ? pick : game.moves.length - 1;
  const mv = game.moves[i];
  const k = pick !== undefined ? marks[i].cls : null;
  const how = (howItEnded(h.Termination) || '').trim();
  const end = won ? `Won ${how}` : lost ? `Lost ${how}` : res === 'd' ? `Draw ${how}` : '';
  const myName = (me === 'w' ? h.White : h.Black) || 'Me';
  const myElo = +(me === 'w' ? h.WhiteElo : h.BlackElo) || 0;
  const opElo = +(o === 'w' ? h.WhiteElo : h.BlackElo) || 0;
  const acc = accuracy(me) || 0;
  openShare({
    fen: mv.after, from: mv.from, to: mv.to, white: me === 'w',
    cls: k ? CLASSES[k] : null,
    kicker: k === 'brilliant' ? 'BRILLIANT MOVE !!' : k === 'great' ? 'GREAT MOVE !' : won ? 'VICTORY' : res === 'd' ? 'DRAW' : 'GAME REVIEW',
    title: k ? `I found ${moveLabel(i)}` : won ? 'I won this one!' : lost ? 'Tough game, lesson learned' : 'A hard-fought game',
    sub: (k ? end : end || 'Reviewed with Stockfish').replace(/\s+/g, ' ').trim(),
    acc: acc.toFixed(1), accColor: accColor(acc), perf: String(perfRating(acc) || '–'),
    counts: ['brilliant', 'great', 'best', 'mistake', 'blunder'].filter((c) => counts[c]).map((c) => ({ label: CLASSES[c].label, sym: CLASSES[c].sym, color: CLASSES[c].color, n: counts[c] })),
    players: `${myName}${myElo ? ` (${myElo})` : ''} vs a ${opElo ? opElo + '-rated ' : ''}opponent`,
    mood: k ? 'proud' : won ? 'happy' : lost ? 'encourage' : 'think',
  }, toast);
}

function renderGraph() {
  const cv = $('#graph');
  const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  if (!W || !game) return;
  cv.width = W * dpr;
  cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const bgG = g.createLinearGradient(0, 0, 0, H);
  bgG.addColorStop(0, '#111725'); bgG.addColorStop(1, '#111725');
  g.fillStyle = bgG;
  g.fillRect(0, 0, W, H);
  const n = game.positions.length;
  const x = (i) => (n > 1 ? (i / (n - 1)) * W : 0);
  const y = (w) => H - (w / 100) * H;
  const pts = [];
  for (let i = 0; i < n && evals[i]; i++) pts.push([x(i), y(evals[i].win)]);
  if (pts.length) {
    g.beginPath();
    g.moveTo(0, H);
    pts.forEach((p) => g.lineTo(p[0], p[1]));
    g.lineTo(pts[pts.length - 1][0], H);
    g.closePath();
    const wg = g.createLinearGradient(0, 0, 0, H);
    wg.addColorStop(0, '#F3F5FA'); wg.addColorStop(1, '#DCE2EE');
    g.fillStyle = wg;
    g.fill();
    g.beginPath();
    pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));

  }
  g.strokeStyle = 'rgba(120,135,155,.55)';
  g.lineWidth = 1;
  g.setLineDash([4, 4]);
  g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  g.setLineDash([]);
  marks.forEach((m, i) => {
    if (!m || !KEY_CLS.includes(m.cls)) return;
    g.fillStyle = CLASSES[m.cls].color;
    g.beginPath(); g.arc(x(i + 1), Math.max(5, Math.min(H - 5, y(evals[i + 1].win))), 4, 0, 7); g.fill();
    g.strokeStyle = '#151B29'; g.lineWidth = 1.5; g.stroke();
  });
  g.strokeStyle = '#F5C451';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(x(cur), 0); g.lineTo(x(cur), H); g.stroke();
}

function renderCoach() {
  const el = $('#coach');
  const av = (mood) => `<div class="coach-av">${gambit(mood, 76)}</div>`;
  if (cur === 0) {
    el.innerHTML = `${av('happy')}<div class="bubble"><div class="bt">Ready to review</div><div class="bs">Step forward with the right arrow, or jump straight to the key moments of the game.</div></div>`;
    return;
  }
  const i = cur - 1;
  const mk = marks[i];
  if (!mk) {
    el.innerHTML = `${av('think')}<div class="bubble"><div class="bt">${esc(moveLabel(i))}</div><div class="bs">Analyzing…</div></div>`;
    return;
  }
  const c = coach(i);
  const k = CLASSES[mk.cls];
  const who = isMine(i) ? '' : '<span class="who-opp">Opponent</span>';
  const tm = clocks && clocks[i] != null ? `<span class="tm">${fmtT(clocks[i])}</span>` : '';
  // Gambit reacts to your moves; for the opponent's, he is happy when they go wrong
  const mood = isMine(i) ? moodForMove(mk.cls) : (['blunder', 'mistake', 'miss'].includes(mk.cls) ? 'happy' : ['brilliant', 'great'].includes(mk.cls) ? 'shocked' : 'normal');
  el.innerHTML = `${av(mood)}<div class="bubble" style="--c:${k.color}">
    <div class="bt">${badge(mk.cls)}<span>${esc(moveLabel(i))}</span><span style="color:${k.color}">${k.label}</span>${who}${tm}</div>
    <div class="bs">${esc(c.text)}</div>
    ${c.line ? `<div class="bl">${c.lineLabel}: <b>${esc(c.line)}</b></div>` : ''}
    <span class="be">${esc(c.evalShift || ('Evaluation ' + evals[cur].text))}</span>
    ${ask && ask.cur === cur ? `<div class="ask-ans">${ask.text}</div>` : ''}
    ${askChips(i)}</div>`;
}

/* Ask Gambit: questions about the move on the board */
function askChips(i) {
  const mv = game.moves[i];
  const mk = marks[i];
  const before = evals[i];
  const after = evals[i + 1];
  const chips = [];
  if (isMine(i) && BAD.includes(mk.cls) && after && after.best && !after.terminal) chips.push(['threat', 'Show the threat']);
  if (mk.bestSan && mk.bestSan !== mv.san) chips.push(['best', 'What should I play?']);
  if (before && before.pv && before.pv.length > 1) chips.push(['line', 'Play the best line']);
  else if (after && after.pv && after.pv.length > 1 && !after.terminal) chips.push(['plan', 'What should I play next?']);
  if (!chips.length) return '';
  return `<div class="ask"><span>Ask Gambit</span>${chips.map(([k, t]) => `<button data-ask="${k}">${t}</button>`).join('')}</div>`;
}
let lineTimer = null;
function playLine(fromPly, pv) {
  clearInterval(lineTimer);
  goto(fromPly, true);
  let k = 0;
  lineTimer = setInterval(() => {
    if (k >= Math.min(6, pv.length) || (k > 0 && !explore)) { clearInterval(lineTimer); return; }
    const u = pv[k++];
    exploreMove(u.slice(0, 2), u.slice(2, 4));
  }, 900);
}
function answer(kind) {
  const i = cur - 1;
  const mv = game.moves[i];
  const mk = marks[i];
  const before = evals[i];
  const after = evals[i + 1];
  if (kind === 'threat') {
    const reply = sim(mv.after, after.best);
    if (!reply) return;
    const wins = reply.captured ? ` It takes ${LE[reply.captured]} on ${reply.to}.` : reply.san.includes('+') ? ' It\'s a check you can\'t ignore.' : '';
    ask = { cur, arrow: after.best, color: '#FF6B5A', text: `${gambit('shocked', 40)}<span>After <b>${esc(mv.san)}</b>, the threat is <b>${esc(reply.san)}</b>.${wins}</span>` };
  } else if (kind === 'best') {
    $('#show-best').checked = true;
    ask = { cur, arrow: before.best, color: '#EDBE4E', text: `${gambit('think', 40)}<span>Instead of <b>${esc(mv.san)}</b>, play <b>${esc(mk.bestSan)}</b>. The gold arrow shows it.</span>` };
    ask.onBefore = true;
  } else if (kind === 'line') {
    if (!isPro()) { openPaywall('line'); return; }
    ask = null;
    playLine(i, before.pv);
    return;
  } else if (kind === 'plan') {
    ask = { cur, arrow: after.best, color: '#5EC4FF', text: `${gambit('think', 40)}<span>The next good move here is <b>${esc((sim(mv.after, after.best) || {}).san || '')}</b>. Expected line: <b>${esc(pvSan(mv.after, after.pv, 4))}</b>.</span>` };
  }
  renderBoard(); renderCoach();
}

function renderMoves() {
  const cell = (i) => {
    const mk = marks[i];
    return `<div class="mv${cur === i + 1 ? ' cur' : ''}${isMine(i) ? '' : ' opp'}" data-i="${i + 1}">${mk ? badge(mk.cls) : '<span class="ph"></span>'}${esc(game.moves[i].san)}</div>`;
  };
  let h = '';
  let i = 0;
  if (game.moves[0].color === 'b') { h += `<div class="mrow"><div class="no">${moveNo(0)}.</div><div></div>${cell(0)}</div>`; i = 1; }
  for (; i < game.moves.length; i += 2) {
    h += `<div class="mrow"><div class="no">${moveNo(i)}.</div>${cell(i)}${i + 1 < game.moves.length ? cell(i + 1) : '<div></div>'}</div>`;
  }
  const box = $('#moves');
  const top = box.scrollTop;
  box.innerHTML = h;
  box.scrollTop = top;
}

function renderOpening() {
  let name = '';
  for (let i = 0; i < marks.length; i++) if (marks[i] && marks[i].opening) name = marks[i].opening;
  $('#opening').innerHTML = name ? `<span>${esc(name)}</span>` : '';
  $('#opening').title = name ? `Opening: ${name}` : '';
}

function setTab(t) {
  tab = t;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('.tabs').classList.toggle('second', t === 'analyse');
  $('#loader').hidden = !(analysing && t === 'bilan');
  $('#tab-bilan').hidden = t !== 'bilan' || analysing;
  $('#tab-analyse').hidden = t !== 'analyse';
}

function renderAll() {
  if (!game) return;
  setTab(tab);
  renderBoard(); renderGraph(); renderCoach(); renderMoves(); renderOpening();
  if (!analysing) renderSummary();
}

function goto(i, keepTab) {
  if (!game) return;
  if (practice) endPractice();
  if (explore) endExplore();
  ask = null;
  // Stepping through quickly: no animation, so every move and its icon show at once.
  const now = performance.now();
  $('.board-box').classList.toggle('fast', now - (goto.last || 0) < 220);
  goto.last = now;
  const prev = cur;
  cur = Math.max(0, Math.min(game.positions.length - 1, i));
  if (!keepTab && tab !== 'analyse') setTab('analyse');
  renderBoard(prev); renderGraph(); renderCoach(); renderMoves();
  const el = document.querySelector('.mv.cur');
  if (el) el.scrollIntoView({ block: 'nearest' });
}

function stopPlay() {
  clearInterval(playTimer);
  playTimer = null;
  $('#n-play').classList.remove('on');
  $('#n-play').innerHTML = ICON_PLAY;
}
function togglePlay() {
  if (!game) return;
  if (playTimer) return stopPlay();
  if (cur >= game.positions.length - 1) goto(0);
  $('#n-play').classList.add('on');
  $('#n-play').innerHTML = ICON_PAUSE;
  playTimer = setInterval(() => {
    if (cur >= game.positions.length - 1) return stopPlay();
    goto(cur + 1);
  }, 1100);
}

function jumpKey(dir) {
  const keys = keyMoments().map((i) => i + 1);
  const target = dir > 0 ? keys.find((k) => k > cur) : [...keys].reverse().find((k) => k < cur);
  if (target) goto(target);
}

/* ---------- Quick engine evaluation (practice, exploration) ---------- */
function quickEval(fen, depth) {
  const p = engQ.then(async () => {
    let ev = null;
    await engine.run([0], async (eng) => { ev = linesToEval(await eng.analyse(fen, depth, 1), fen.split(' ')[1]); }, () => true);
    return ev;
  });
  engQ = p.catch(() => null);
  return p;
}
const shownFen = () => (override ? override.fen : game.positions[cur]);
const canMove = () => game && !(practice && (practice.state !== 'ask' || practice.busy));

/* ---------- Practice your mistakes ---------- */
function practiceList() {
  const out = [];
  marks.forEach((m, i) => { if (m && isMine(i) && BAD.includes(m.cls) && evals[i] && evals[i].best) out.push(i); });
  return out;
}

function startPractice() {
  const list = practiceList();
  if (!list.length) return;
  stopPlay();
  setTab('analyse');
  practice = { list, k: 0, solved: 0, tries: 0, sel: null, state: 'ask', busy: false };
  $('#tab-analyse').classList.add('practicing');
  showPuzzle();
}

function endPractice() {
  practice = null;
  override = null;
  $('#tab-analyse').classList.remove('practicing');
  $('#board').classList.remove('playable');
}

function showPuzzle() {
  const i = practice.list[practice.k];
  sel = null;
  practice.state = 'ask';
  practice.tries = 0;
  cur = i;
  const prevMv = i > 0 ? game.moves[i - 1] : null;
  override = { fen: game.positions[i], last: prevMv };
  if ((game.positions[i].split(' ')[1] === 'w') !== whiteBottom()) flip = !flip;
  renderBoard(); renderGraph(); renderMoves(); renderPracticePanel();
}

function renderPracticePanel(msg, kind) {
  const i = practice.list[practice.k];
  const mk = marks[i];
  const k = CLASSES[mk.cls];
  const side = game.moves[i].color === 'w' ? 'White' : 'Black';
  const n = practice.list.length;
  const head = `<div class="pr-top"><span>Practice</span><span class="pr-n">${practice.k + 1} / ${n}</span><span class="pr-ok">${practice.solved} solved</span><button class="ghost pr-x" data-pr="quit" title="Stop practice">✕</button></div>`;
  let body;
  if (practice.state === 'ask') {
    body = `<div class="bt">Find a better move for ${side}</div>
      <div class="bs">In the game you played <b>${esc(game.moves[i].san)}</b> here ${badge(mk.cls)} <span style="color:${k.color};font-weight:700">${k.label}</span>.</div>
      ${msg ? `<div class="pr-msg ${kind || ''}">${msg}</div>` : ''}
      <div class="pr-act"><button data-pr="hint">Hint</button><button data-pr="show">Show solution</button><button data-pr="next">Skip</button></div>`;
  } else {
    body = `<div class="pr-msg ${kind || ''}">${msg}</div>
      <div class="pr-act"><button class="primary" data-pr="next">${practice.k + 1 < n ? 'Next mistake' : 'Finish'}</button></div>`;
  }
  $('#coach').innerHTML = `<div class="coach-av">${gambit(practice.state === 'ask' ? (kind === 'bad' ? 'encourage' : 'think') : kind === 'good' ? 'proud' : 'normal', 76)}</div><div class="bubble practice">${head}${body}</div>`;
}

async function tryMove(from, to) {
  const i = practice.list[practice.k];
  const fen = game.positions[i];
  const c = new Chess(fen);
  let m;
  try { m = c.move({ from, to, promotion: 'q' }); } catch (e) { m = null; }
  if (!m) return;
  sel = null;
  const uci = m.from + m.to + (m.promotion || '');
  const best = evals[i].best;
  const played = game.moves[i];
  const bestSan = marks[i].bestSan;
  const showTry = (cls) => { override = { fen: c.fen(), last: m, cls }; renderBoard(); tick(!!m.captured); };
  const back = () => setTimeout(() => { if (practice && practice.list[practice.k] === i && practice.state === 'ask') { override = { fen, last: i > 0 ? game.moves[i - 1] : null }; renderBoard(); } }, 900);

  if (uci === best) {
    practice.solved++; practice.state = 'done';
    showTry('best');
    return renderPracticePanel(`Correct! <b>${esc(m.san)}</b> is the best move.`, 'good');
  }
  if (uci === played.from + played.to + (played.promotion || '')) {
    showTry(marks[i].cls); back();
    return renderPracticePanel('That\'s the move you played in the game. Try something else.', 'bad');
  }
  // Another move: ask Stockfish whether it is just as good.
  showTry(null);
  renderPracticePanel('Checking your move…');
  practice.busy = true;
  const ev = await quickEval(c.fen(), 12);
  if (!practice || practice.list[practice.k] !== i) return;
  practice.busy = false;
  const white = played.color === 'w';
  const win = ev ? (white ? ev.win : 100 - ev.win) : 0;
  const loss = marks[i].wb - win;
  practice.tries++;
  if (loss <= 4) {
    practice.solved++; practice.state = 'done';
    showTry(loss <= 1 ? 'best' : 'excellent');
    return renderPracticePanel(`Good move! <b>${esc(m.san)}</b> works too${bestSan && bestSan !== m.san ? `. The engine's top choice was <b>${esc(bestSan)}</b>` : ''}.`, 'good');
  }
  showTry(loss < 10 ? 'inaccuracy' : loss < 20 ? 'mistake' : 'blunder'); back();
  renderPracticePanel(`<b>${esc(m.san)}</b> isn't it${practice.tries >= 2 ? ' either' : ''}. Try again${practice.tries >= 2 ? ', or ask for a hint' : ''}.`, 'bad');
}

function practiceAction(act) {
  if (!practice || practice.busy) return;
  const i = practice.list[practice.k];
  if (act === 'quit') { endPractice(); goto(cur); return; }
  if (act === 'hint') {
    sel = evals[i].best.slice(0, 2);
    renderBoard();
    renderPracticePanel('Hint: move the highlighted piece.');
  } else if (act === 'show') {
    const c = new Chess(game.positions[i]);
    const b = evals[i].best;
    const m = c.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] });
    practice.state = 'done';
    override = { fen: c.fen(), last: m, cls: 'best', arrow: null };
    renderBoard(); tick(!!m.captured);
    renderPracticePanel(`The best move was <b>${esc(m.san)}</b>.`, '');
  } else if (act === 'next') {
    if (practice.k + 1 >= practice.list.length) {
      const n = practice.list.length;
      const s = practice.solved;
      practice.state = 'end';
      $('#coach').innerHTML = `<div class="coach-av">${gambit(s === n ? 'proud' : 'encourage', 76)}</div><div class="bubble practice"><div class="bt">Practice finished</div><div class="bs">You found <b>${s} of ${n}</b> better moves.${s === n ? ' Perfect!' : ''}</div><div class="pr-act"><button data-pr="restart">Start again</button><button class="primary" data-pr="quit">Back to the review</button></div></div>`;
      return;
    }
    practice.k++;
    showPuzzle();
  }
}

/* ---------- Moving pieces: click-click or drag-and-drop ---------- */
let drag = null;
function legalTargets(from) {
  try { return new Chess(shownFen()).moves({ square: from, verbose: true }).map((m) => m.to); } catch (e) { return []; }
}
function playFrom(from, to) {
  sel = null;
  if (practice) return tryMove(from, to);
  return exploreMove(from, to);
}
function sqAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const sq = el && el.closest('#board .sq');
  return sq ? sq.dataset.sq : null;
}
$('#board').addEventListener('pointerdown', (e) => {
  if (!canMove() || e.button !== 0) return;
  const el = e.target.closest('.sq');
  if (!el) return;
  const sq = el.dataset.sq;
  if (sel && sel !== sq && legalTargets(sel).includes(sq)) { playFrom(sel, sq); return; }
  const c = new Chess(shownFen());
  const p = c.get(sq);
  if (!p || p.color !== c.turn()) { if (sel) { sel = null; renderBoard(); } return; }
  const again = sel === sq;
  sel = sq;
  renderBoard();
  const pcEl = document.querySelector(`#board [data-sq="${sq}"] .pc`);
  if (!pcEl) return;
  const size = pcEl.parentElement.getBoundingClientRect().width;
  const ghost = document.createElement('div');
  ghost.className = `pc ${p.color}${p.type} ghost`;
  ghost.style.width = ghost.style.height = size + 'px';
  ghost.style.transform = `translate(${e.clientX - size / 2}px, ${e.clientY - size / 2}px)`;
  document.body.appendChild(ghost);
  pcEl.classList.add('lifted');
  drag = { from: sq, ghost, size, again, moved: false, x0: e.clientX, y0: e.clientY };
  $('#board').setPointerCapture(e.pointerId);
  e.preventDefault();
});
$('#board').addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) > 4) drag.moved = true;
  drag.ghost.style.transform = `translate(${e.clientX - drag.size / 2}px, ${e.clientY - drag.size / 2}px)`;
  const over = sqAt(e.clientX, e.clientY);
  document.querySelectorAll('#board .sq.over').forEach((x) => x.classList.remove('over'));
  if (over && over !== drag.from && legalTargets(drag.from).includes(over)) document.querySelector(`#board [data-sq="${over}"]`).classList.add('over');
});
function endDrag(e, cancel) {
  if (!drag) return;
  const d = drag;
  drag = null;
  d.ghost.remove();
  const to = cancel ? null : sqAt(e.clientX, e.clientY);
  if (to && to !== d.from && legalTargets(d.from).includes(to)) { playFrom(d.from, to); return; }
  if (!d.moved && d.again) sel = null;   // second click on the same piece: deselect
  renderBoard();
}
$('#board').addEventListener('pointerup', (e) => endDrag(e, false));
$('#board').addEventListener('pointercancel', (e) => endDrag(e, true));

/* ---------- Free exploration: play your own moves from any position ---------- */
function exploreMove(from, to) {
  const c = new Chess(shownFen());
  let m;
  try { m = c.move({ from, to, promotion: 'q' }); } catch (e) { m = null; }
  if (!m) { renderBoard(); return; }
  const uci = m.from + m.to + (m.promotion || '');
  const next = game.moves[cur];
  if (!explore && next && next.from + next.to + (next.promotion || '') === uci) { goto(cur + 1); return; }
  if (!explore) explore = { root: cur, ucis: [], states: [] };
  explore.ucis.push(uci);
  const st = { fen: c.fen(), last: m, cls: null, arrow: null, ev: null };
  explore.states.push(st);
  override = st;
  if (tab !== 'analyse') setTab('analyse');
  renderBoard(); tick(!!m.captured); renderExplorePanel();
  evalExplore(st);
}
async function evalExplore(st) {
  if (analysing || !engine) { renderExplorePanel(); return; }
  const ev = await quickEval(st.fen, 14);
  st.ev = ev;
  st.arrow = ev && ev.best && $('#show-best').checked ? ev.best : null;
  if (override !== st) return;
  renderBoard(); renderExplorePanel();
}
function renderExplorePanel() {
  if (!explore) return;
  const st = explore.states[explore.states.length - 1];
  const line = pvSan(game.positions[explore.root], explore.ucis, 99);
  let evTxt = analysing ? 'Evaluation available when the analysis is done.' : 'Stockfish is thinking…';
  let bestTxt = '';
  if (st.ev) {
    evTxt = `Evaluation <span class="be">${esc(st.ev.text)}</span>`;
    const bm = sim(st.fen, st.ev.best);
    if (bm) bestTxt = `<div class="bs">Best move here: <b>${esc(bm.san)}</b></div>`;
  } else if (new Chess(st.fen).isGameOver()) evTxt = new Chess(st.fen).isCheckmate() ? 'Checkmate!' : 'Draw.';
  $('#coach').innerHTML = `<div class="coach-av">${gambit('think', 76)}</div><div class="bubble explore">
    <div class="pr-top"><span>Your line</span><button class="ghost pr-x" data-ex="back" title="Back to the game">✕</button></div>
    <div class="exline">${esc(line)}</div>
    <div class="bs">${evTxt}</div>${bestTxt}
    <div class="pr-act"><button data-ex="undo">Undo</button><button class="primary" data-ex="back">Back to the game</button></div></div>`;
}
function endExplore() {
  explore = null;
  override = null;
  sel = null;
}
function exploreUndo() {
  if (!explore) return;
  explore.ucis.pop();
  explore.states.pop();
  if (!explore.states.length) { const r = explore.root; endExplore(); goto(r, true); return; }
  override = explore.states[explore.states.length - 1];
  renderBoard(); renderExplorePanel();
}
$('#coach').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ex]');
  if (!b || !explore) return;
  if (b.dataset.ex === 'undo') exploreUndo();
  else { const r = explore.root; endExplore(); goto(r, true); }
});

$('#coach').addEventListener('click', (e) => {
  const q = e.target.closest('[data-ask]');
  if (q) { answer(q.dataset.ask); return; }
  const b = e.target.closest('[data-pr]');
  if (!b) return;
  if (b.dataset.pr === 'restart') { startPractice(); return; }
  practiceAction(b.dataset.pr);
});

/* ---------- Export: annotated PGN ---------- */
const NAG = { brilliant: '!!', great: '!', inaccuracy: '?!', mistake: '?', miss: '?', blunder: '??' };
function annotatedPgn() {
  const h = game.headers;
  const keys = ['Event', 'Site', 'Date', 'UTCDate', 'UTCTime', 'StartTime', 'EndTime', 'White', 'Black', 'Result', 'WhiteElo', 'BlackElo', 'TimeControl', 'ECO', 'Termination', 'FEN', 'SetUp'];
  let out = keys.filter((k) => h[k]).map((k) => `[${k} "${String(h[k]).replace(/"/g, "'")}"]`).join('\n');
  out += `\n[Annotator "Chess Analyzer (Stockfish)"]\n\n`;
  const parts = [];
  game.moves.forEach((m, i) => {
    const no = moveNo(i);
    if (m.color === 'w') parts.push(`${no}.`);
    else if (i === 0) parts.push(`${no}...`);
    const mk = marks[i];
    let t = m.san + (mk && NAG[mk.cls] ? NAG[mk.cls] : '');
    const ev = evals[i + 1];
    const com = [];
    if (ev && (ev.cp != null || ev.mate != null)) com.push(`[%eval ${ev.mate != null ? '#' + ev.mate : (ev.cp / 100).toFixed(2)}]`);
    if (mk && BAD.includes(mk.cls) && mk.bestSan) com.push(`${CLASSES[mk.cls].label}. Best was ${mk.bestSan}.`);
    if (mk && mk.cls === 'brilliant') com.push('Brilliant move.');
    if (com.length) t += ` { ${com.join(' ')} }`;
    parts.push(t);
  });
  return out + parts.join(' ') + ' ' + (h.Result || '*') + '\n';
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, 2200);
}

/* ---------- Clocks: seconds spent on each move ---------- */
function readClocks(src, n, headers) {
  let left = null;
  let base = null;
  let inc = 0;
  if (src.moveTimestamps) {
    left = String(src.moveTimestamps).split(',').map((x) => +x / 10);
    if (src.baseTime) base = +src.baseTime / 10;
    if (src.increment) inc = +src.increment / 10;
  } else if (src.pgn && /%clk/.test(src.pgn)) {
    left = [...src.pgn.matchAll(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((x) => +x[1] * 3600 + +x[2] * 60 + +x[3]);
  }
  if (!left || left.length < n || left.some(isNaN)) return null;
  const tc = String(headers.TimeControl || '');
  if (base == null && /^\d+(\+\d+)?$/.test(tc)) { base = +tc.split('+')[0]; inc = +(tc.split('+')[1] || 0); }
  if (base == null) base = Math.max(left[0], left[1] || 0);
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = i >= 2 ? left[i - 2] : base;
    const t = prev - left[i] + (i >= 2 ? inc : 0);
    out.push(t >= 0 ? t : null);
  }
  return out;
}

/* ---------- Board theme: the same board and pieces as on chess.com ---------- */
const THEME_HOST = /^https:\/\/([a-z0-9-]+\.)*(chess\.com|chesscomfiles\.com)\//;
async function applyTheme(t) {
  if (!t && hasExt) { try { t = (await chrome.storage.local.get('boardTheme')).boardTheme; } catch (e) { t = null; } }
  const box = $('.board-box');
  const css = [];
  const okColor = (c) => typeof c === 'string' && /^rgba?\([\d\s.,]+\)$|^#[0-9a-f]{3,8}$/i.test(c);
  if (t && okColor(t.light) && okColor(t.dark)) css.push(`:root{--light:${t.light};--dark:${t.dark}}`);
  if (t && typeof t.board === 'string' && THEME_HOST.test(t.board)) {
    css.push(`.board-box.themed .board{background:url("${encodeURI(t.board)}") center/100% 100%}`);
    box.classList.add('themed');
  } else box.classList.remove('themed');
  if (t && typeof t.pieces === 'string' && THEME_HOST.test(t.pieces) && t.pieces.includes('{p}')) {
    for (const c of 'wb') for (const p of 'pnbrqk') css.push(`.pc.${c}${p}{background-image:url("${encodeURI(t.pieces.replace('{p}', c + p))}")}`);
  }
  let st = $('#theme-css');
  if (!st) { st = document.createElement('style'); st.id = 'theme-css'; document.head.appendChild(st); }
  st.textContent = css.join('\n');
}

/* ---------- History, for the "My progress" page (stored on this computer only) ---------- */
const HISTORY_MAX = 400;
function hashStr(t) { let h = 5381; for (let k = 0; k < t.length; k++) h = ((h << 5) + h + t.charCodeAt(k)) | 0; return (h >>> 0).toString(36); }
function gameDate(h) {
  const d = String(h.UTCDate || h.Date || '').match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  if (!d) return Date.now();
  const t = String(h.UTCTime || h.StartTime || '00:00:00').match(/^(\d{2}):(\d{2}):(\d{2})/) || [0, '00', '00', '00'];
  return Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2], +t[3]);
}
// The kind of mistake, so the progress page can find patterns across games.
function motifOf(i) {
  const mv = game.moves[i];
  const mk = marks[i];
  const before = evals[i];
  const after = evals[i + 1];
  const sgn = mv.color === 'w' ? 1 : -1;
  const mB = before.mate != null ? before.mate * sgn : null;
  const mA = after.mate != null ? after.mate * sgn : null;
  if (mA !== null && mA < 0 && !(mB !== null && mB < 0)) return 'mate_allowed';
  if (mB !== null && mB > 0 && !(mA !== null && mA > 0)) return 'mate_missed';
  if (mk.cls === 'miss') return 'unpunished';
  const reply = sim(mv.after, after.best);
  if (reply && reply.captured) {
    const c = new Chess(mv.after);
    const defended = c.attackers(reply.to, mv.color).length > 0;
    if (!defended || VAL[reply.captured] > VAL[reply.piece]) return 'hanging';
  }
  const bm = sim(mv.before, before.best);
  if (bm && bm.captured && bm.san !== mv.san) return 'missed_win';
  if (reply && reply.san.includes('+')) return 'check';
  const ph = phaseOf(i);
  return ph === 'o' ? 'opening' : ph === 'e' ? 'endgame' : 'positional';
}

async function saveHistory() {
  if (!hasExt || !game) return;
  const mine = game.moves.map((m, i) => i).filter((i) => isMine(i) && marks[i]);
  if (mine.length < 5) return;
  const h = game.headers;
  const o = opp();
  const res = { '1-0': 'w', '0-1': 'b', '1/2-1/2': 'd' }[h.Result];
  const counts = {};
  mine.forEach((i) => { counts[marks[i].cls] = (counts[marks[i].cls] || 0) + 1; });
  let opening = '';
  marks.forEach((m) => { if (m && m.opening) opening = m.opening; });
  const ph = (code) => { const a = accuracy(me, code); return a === null ? null : Math.round(a * 10) / 10; };
  const timed = clocks ? mine.filter((i) => clocks[i] != null) : [];
  const rec = {
    id: game.srcId,
    ts: gameDate(h),
    savedAt: Date.now(),
    hasTime: /^\d{2}:\d{2}/.test(String(h.UTCTime || h.StartTime || '')),
    termination: h.Termination || '',
    plies: game.moves.length,
    me,
    name: (me === 'w' ? h.White : h.Black) || '',
    opp: (o === 'w' ? h.White : h.Black) || '',
    oppElo: +(o === 'w' ? h.WhiteElo : h.BlackElo) || null,
    elo: +(me === 'w' ? h.WhiteElo : h.BlackElo) || null,
    result: !res ? '?' : res === 'd' ? 'draw' : res === me ? 'win' : 'loss',
    acc: Math.round((accuracy(me) || 0) * 10) / 10,
    oppAcc: accuracy(o) === null ? null : Math.round(accuracy(o) * 10) / 10,
    perf: perfRating(accuracy(me)),
    opening,
    tc: h.TimeControl || '',
    phases: { o: ph('o'), m: ph('m'), e: ph('e') },
    counts,
    moves: mine.length,
    avgTime: timed.length ? Math.round((timed.reduce((x, i) => x + clocks[i], 0) / timed.length) * 10) / 10 : null,
    rushed: timed.length ? timed.filter((i) => clocks[i] < 3 && BAD.includes(marks[i].cls)).length : null,
    pgn: annotatedPgn(),
    // Your mistakes, as positions to train on
    errors: mine.filter((i) => ['mistake', 'blunder', 'miss'].includes(marks[i].cls) && evals[i].best).map((i) => ({
      id: game.srcId + ':' + i,
      ply: i,
      no: moveNo(i),
      fen: game.moves[i].before,
      played: game.moves[i].san,
      best: evals[i].best,
      bestSan: marks[i].bestSan,
      cls: marks[i].cls,
      wb: Math.round(marks[i].wb * 10) / 10,
      loss: Math.round(marks[i].loss * 10) / 10,
      motif: motifOf(i),
      rushed: !!(clocks && clocks[i] != null && clocks[i] < 3),
    })),
    // Had a winning position (85%+) and didn't win
    threw: res !== me && game.positions.some((f, k) => evals[k] && (me === 'w' ? evals[k].win : 100 - evals[k].win) >= 85),
    // The opponent's mistakes you could have punished
    oppErrors: game.moves.filter((m, i) => m.color === o && marks[i] && ['mistake', 'blunder'].includes(marks[i].cls)).length,
  };
  try {
    const all = (await chrome.storage.local.get('history')).history || {};
    all[rec.id] = rec;
    const ids = Object.keys(all).sort((a, b) => (all[b].ts || 0) - (all[a].ts || 0));
    ids.slice(HISTORY_MAX).forEach((k) => { delete all[k]; });
    await chrome.storage.local.set({ history: all });
  } catch (e) { /* storage full or unavailable: the review still works */ }
}

/* ---------- Chargement de la partie ---------- */
function applyTcn(c, list) {
  for (const m of decodeTcn(list)) {
    try { c.move(m); } catch (e) {
      const k = c.get(m.from);
      const t = c.get(m.to);
      if (k && k.type === 'k' && t && t.type === 'r' && t.color === k.color) {
        c.move({ from: m.from, to: (m.to[0] > m.from[0] ? 'g' : 'c') + m.from[1] });
      } else throw e;
    }
  }
}

function buildGame(src) {
  let c = new Chess();
  let headers = {};
  let done = false;
  if (src.moveList) {
    try {
      headers = src.pgnHeaders || {};
      if (headers.FEN) c.load(headers.FEN);
      applyTcn(c, src.moveList);
      done = c.history().length > 0;
    } catch (e) { c = new Chess(); done = false; }
  }
  if (!done && src.pgn) {
    c.loadPgn(src.pgn);
    headers = { ...(c.getHeaders ? c.getHeaders() : c.header()), ...(src.pgnHeaders || {}) };
    done = true;
  }
  if (!done && src.sanMoves) {
    for (const s of src.sanMoves) c.move(s);
    headers = src.pgnHeaders || {};
  }
  headers = { ...headers };
  for (const k of Object.keys(headers)) if (headers[k] == null || ['null', '?', 'undefined'].includes(String(headers[k]))) delete headers[k];
  const moves = c.history({ verbose: true });
  if (!moves.length) throw new Error('No moves found in this game.');
  return {
    headers,
    moves,
    positions: [moves[0].before, ...moves.map((m) => m.after)],
    orientation: src.bottomColor === 'b' ? 'b' : 'w',
  };
}

function start(src) {
  if (practice) endPractice();
  if (explore) endExplore();
  game = buildGame(src);
  game.srcId = src.id && !String(src.id).startsWith('local_') ? String(src.id) : 'pgn_' + hashStr(game.moves.map((m) => m.san).join(' ') + (game.headers.White || '') + (game.headers.Black || '') + (game.headers.Date || ''));
  me = game.orientation;
  game.fromSite = !!(src.bottomColor || src.username);
  const u = String(src.username || '').toLowerCase();
  if (src.username && hasExt && !BATCH) chrome.storage.local.set({ username: String(src.username) }).catch(() => {});
  if (u && String(game.headers.White || '').toLowerCase() === u) me = 'w';
  else if (u && String(game.headers.Black || '').toLowerCase() === u) me = 'b';
  applyTheme(src.theme);
  clocks = readClocks(src, game.moves.length, game.headers);
  cur = 0;
  flip = false;
  document.title = `Review: ${game.headers.White || 'White'} - ${game.headers.Black || 'Black'}`;
  analyse();
}

function openPgnDialog(msg) {
  if (msg) $('#pgn-msg').textContent = msg;
  $('#pgn-err').textContent = '';
  $('#pgn-dialog').showModal();
}

async function boot() {
  $('#n-play').innerHTML = ICON_PLAY;
  const saved = localStorage.getItem('depth');
  await loadPro();
  updateProButton();
  if (!BATCH) {
    const prog = (v) => window.open((hasExt ? chrome.runtime.getURL('progress.html') : 'progress.html') + '#' + v, '_blank');
    initNews($('#news-btn'), prog);
    setTimeout(nudge, 4000);   // after the page has settled, never during the first seconds
  }
  $('#depth').value = saved && ['10', '14', '18'].includes(saved) && (saved !== '18' || isPro()) ? saved : '14';
  $('#btn-sound').classList.toggle('off', !soundOn);
  if (BATCH) {   // faster depth, no sound, for imports
    const o = document.createElement('option');
    o.value = '12'; o.textContent = 'Import (12)';
    $('#depth').appendChild(o);
    $('#depth').value = '12';
    soundOn = false;
  }
  try { openings = await (await fetch('openings.json')).json(); } catch (e) { openings = null; }

  const hid = new URLSearchParams(location.search).get('h');
  if (hid && hasExt) {
    const rec = ((await chrome.storage.local.get('history')).history || {})[hid];
    if (rec) { try { start({ id: rec.id, pgn: rec.pgn, bottomColor: rec.me }); return; } catch (e) { /* fall through */ } }
  }
  const id = new URLSearchParams(location.search).get('g');
  if (id && hasExt) {
    const key = 'game_' + id;
    const data = (await chrome.storage.local.get(key))[key];
    try {
      if (!data) throw new Error('not found');
      start(data);
    } catch (e) {
      if (BATCH) { batchDone(false); return; }
      openPgnDialog('This game could not be loaded automatically. Paste its PGN here (on chess.com: Share, then the PGN tab).');
    }
    return;
  }
  openPgnDialog();
}

/* ---------- Événements ---------- */
$('#n-first').onclick = () => { stopPlay(); goto(0); };
$('#n-prev').onclick = () => { stopPlay(); goto(cur - 1); };
$('#n-next').onclick = () => { stopPlay(); goto(cur + 1); };
$('#n-last').onclick = () => { stopPlay(); if (game) goto(game.positions.length - 1); };
$('#n-play').onclick = togglePlay;
$('#n-flip').onclick = () => { flip = !flip; if (game) renderBoard(); };
$('#k-prev').onclick = () => jumpKey(-1);
$('#k-next').onclick = () => jumpKey(1);
$('#show-best').onchange = () => game && renderBoard();
$('#btn-rerun').onclick = () => game && analyse();
$('#btn-pgn').onclick = () => openPgnDialog();
// "More" menu in the header
const closeMenu = () => { $('#menu-pop').hidden = true; $('#btn-more').setAttribute('aria-expanded', 'false'); };
$('#btn-more').onclick = (e) => { e.stopPropagation(); const open = $('#menu-pop').hidden; $('#menu-pop').hidden = !open; $('#btn-more').setAttribute('aria-expanded', String(open)); };
$('#menu-pop').addEventListener('click', (e) => { if (e.target.closest('button') && e.target.closest('#btn-sound') == null) closeMenu(); });
document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
$('#btn-progress').onclick = () => { if (hasExt) window.open(chrome.runtime.getURL('progress.html'), '_blank'); else location.href = 'progress.html'; };
$('#btn-share').onclick = shareGame;
$('#share-game').onclick = shareGame;
$('#btn-export').onclick = async () => {
  if (!game || analysing) { toast('Wait for the analysis to finish.'); return; }
  try { await navigator.clipboard.writeText(annotatedPgn()); toast('Annotated PGN copied'); } catch (e) { toast('Could not copy the PGN'); }
};
$('#btn-sound').onclick = () => {
  soundOn = !soundOn;
  localStorage.setItem('sound', soundOn ? '1' : '0');
  $('#btn-sound').classList.toggle('off', !soundOn);
};
let depthPrev = null;
$('#depth').onfocus = () => { depthPrev = $('#depth').value; };
$('#depth').onmousedown = () => { depthPrev = $('#depth').value; };
function updateProButton() {
  const b = $('#pro-btn');
  if (b) b.hidden = true;
}
if ($('#pro-btn')) $('#pro-btn').onclick = null;
if ($('#btn-pro-menu')) $('#btn-pro-menu').remove();
onProChange(updateProButton);
$('#depth').onchange = () => {
  if ($('#depth').value === '18' && !isPro()) { $('#depth').value = depthPrev && depthPrev !== '18' ? depthPrev : '14'; openPaywall('deep'); return; } localStorage.setItem('depth', $('#depth').value); if (hasExt) chrome.storage.local.set({ depth: +$('#depth').value }); if (game) analyse(); };
$('#pgn-cancel').onclick = () => $('#pgn-dialog').close();
$('#pgn-ok').onclick = () => {
  const pgn = $('#pgn-text').value.trim();
  if (!pgn) { $('#pgn-err').textContent = 'Paste a PGN.'; return; }
  try {
    start({ pgn });
    $('#pgn-dialog').close();
  } catch (e) {
    $('#pgn-err').textContent = 'Could not read this PGN: ' + e.message;
  }
};
document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => { if (practice && b.dataset.tab === 'bilan') { endPractice(); renderBoard(); renderCoach(); } setTab(b.dataset.tab); if (b.dataset.tab === 'bilan' && game && !analysing) renderSummary(); }; });
$('#moves').addEventListener('click', (e) => {
  const el = e.target.closest('.mv');
  if (el) { stopPlay(); goto(+el.dataset.i); }
});
$('#summary').addEventListener('click', (e) => {
  const k = e.target.closest('.key, .tlong');
  const asme = e.target.closest('.asme button');
  if (asme) { me = asme.dataset.me; renderSummary(); renderMoves(); return; }
  if (e.target.closest('#open-progress')) { $('#btn-progress').click(); return; }
  if (e.target.closest('#toggle-counts')) {
    const t = $('#summary .counts');
    const open = t.classList.toggle('compact');
    e.target.textContent = open ? 'Show all 10 classifications' : 'Show less';
    return;
  }
  if (k) goto(+k.dataset.i);
  else if (e.target.closest('#start-practice')) startPractice();
  else if (e.target.id === 'start-review') goto(cur === 0 ? 1 : cur);
});
const graphPly = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  return Math.max(0, Math.min(game.positions.length - 1, Math.round(((e.clientX - r.left) / r.width) * (game.positions.length - 1))));
};
$('#graph').addEventListener('click', (e) => { if (game) { stopPlay(); goto(graphPly(e)); } });
$('#graph').addEventListener('mousemove', (e) => {
  if (!game) return;
  const p = graphPly(e);
  const tip = $('#graph-tip');
  if (!evals[p]) { tip.hidden = true; return; }
  tip.hidden = false;
  tip.textContent = (p ? moveLabel(p - 1) + '  ' : 'Start  ') + evals[p].text;
  const r = e.currentTarget.getBoundingClientRect();
  tip.style.left = Math.max(60, Math.min(r.width - 60, e.clientX - r.left)) + 'px';
});
$('#graph').addEventListener('mouseleave', () => { $('#graph-tip').hidden = true; });
document.addEventListener('keydown', (e) => {
  if (!game || $('#pgn-dialog').open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (practice && e.key === 'Escape') { practiceAction('quit'); e.preventDefault(); return; }
  if (explore && (e.key === 'ArrowLeft' || e.key === 'Backspace')) { exploreUndo(); e.preventDefault(); return; }
  if (explore && e.key === 'Escape') { const r = explore.root; endExplore(); goto(r, true); e.preventDefault(); return; }
  if (e.key === 'ArrowLeft') { stopPlay(); goto(cur - 1); }
  else if (e.key === 'ArrowRight') { stopPlay(); goto(cur + 1); }
  else if (e.key === 'Home' || e.key === 'ArrowUp') { stopPlay(); goto(0); }
  else if (e.key === 'End' || e.key === 'ArrowDown') { stopPlay(); goto(game.positions.length - 1); }
  else if (e.key === ' ') { if (document.activeElement) document.activeElement.blur(); togglePlay(); }
  else if (e.key === 'f' || e.key === 'F') { flip = !flip; renderBoard(); }
  else return;
  e.preventDefault();
});
window.addEventListener('resize', () => game && renderGraph());

boot();
