// Pré-analyse en arrière-plan : les évaluations sont mises en cache pour que le bilan s'ouvre instantanément.
import { Chess } from './lib/chess.js';
import { EnginePool, poolSize, terminalEval, linesToEval, evalKey } from './core.js';

let engine = null;
let queue = [];
let depth = 14;
let running = false;
let idle = null;
const done = new Set();

function armIdle() {
  clearTimeout(idle);
  idle = setTimeout(() => { if (!running && !queue.length) window.close(); }, 5 * 60 * 1000);
}

async function pump() {
  if (running) return;
  running = true;
  try {
    if (!engine) engine = new EnginePool(poolSize(4), 16);
    while (queue.length) {
      const batch = queue;
      const d = depth;
      queue = [];
      // Un seul moteur travaille quand les coups arrivent un par un, tous quand la partie arrive d'un bloc.
      await engine.run(batch, async (eng, fen) => {
        const key = evalKey(d, fen);
        if (done.has(key)) return;
        const c = new Chess(fen);
        if (terminalEval(c)) return;
        const ev = linesToEval(await eng.analyse(fen, d, 1), c.turn());
        if (!ev) return;
        done.add(key);
        chrome.runtime.sendMessage({ type: 'pre-result', key, ev }).catch(() => {});
      }, () => true);
    }
  } finally {
    running = false;
    armIdle();
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== 'pre-run') return;
  try {
    const c = new Chess();
    c.loadPgn(msg.pgn);
    const moves = c.history({ verbose: true });
    if (!moves.length) return;
    depth = msg.depth || 14;
    const fens = [moves[0].before, ...moves.map((m) => m.after)].filter((f) => !done.has(evalKey(depth, f)));
    queue = queue.concat(fens.filter((f) => !queue.includes(f)));
    pump();
  } catch (e) { /* PGN illisible : le bilan fera l'analyse lui-même */ }
});
armIdle();
