// Moteur Stockfish et conversion des évaluations (partagé entre le bilan et la pré-analyse).
/* ---------- Moteur ---------- */
export class Engine {
  constructor(hash) {
    this.hash = hash;
    this.w = new Worker('engine/stockfish-19-lite-single.js');
    this.w.onmessage = (e) => { for (const l of String(e.data).split('\n')) this.handle(l.trim()); };
    this.waiters = [];
    this.job = null;
    this.chain = Promise.resolve();
    this.ready = this.init();
  }
  send(cmd) { this.w.postMessage(cmd); }
  waitFor(token) { return new Promise((res) => this.waiters.push({ token, res })); }
  async init() {
    this.send('uci');
    await this.waitFor('uciok');
    this.send('setoption name Hash value ' + (this.hash || 64));
    this.send('isready');
    await this.waitFor('readyok');
  }
  handle(line) {
    const i = this.waiters.findIndex((w) => line === w.token);
    if (i >= 0) this.waiters.splice(i, 1)[0].res();
    if (!this.job) return;
    if (line.startsWith('info ')) {
      const sc = line.match(/ score (cp|mate) (-?\d+)/);
      const pv = line.match(/ pv (.+)$/);
      if (!sc || !pv) return;
      const k = line.match(/ multipv (\d+)/);
      this.job.lines[k ? +k[1] : 1] = { type: sc[1], val: +sc[2], pv: pv[1].split(' ') };
    } else if (line.startsWith('bestmove')) {
      const job = this.job;
      this.job = null;
      job.res(job.lines);
    }
  }
  stop() { if (this.job) this.send('stop'); }
  analyse(fen, depth, multipv) {
    const run = () => new Promise((res) => {
      this.job = { lines: {}, res };
      this.send('setoption name MultiPV value ' + (multipv || 1));
      this.send('position fen ' + fen);
      this.send('go depth ' + depth);
    });
    this.chain = this.chain.then(() => this.ready).then(run);
    return this.chain;
  }
}

/* ---------- Évaluation et classification ---------- */
export const winFromCp = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

export function toEval(line, turn) {
  const s = turn === 'w' ? 1 : -1;
  if (line.type === 'mate') {
    const m = s * line.val;
    return { mate: m, win: m > 0 ? 100 : 0, text: (m > 0 ? '+' : '-') + 'M' + Math.abs(m) };
  }
  const cp = s * line.val;
  return { cp, win: winFromCp(cp), text: (cp > 0 ? '+' : '') + (cp / 100).toFixed(1) };
}

export function terminalEval(c) {
  if (c.isCheckmate()) {
    const whiteWins = c.turn() === 'b';
    return { win: whiteWins ? 100 : 0, text: whiteWins ? '1-0' : '0-1', terminal: 'mate' };
  }
  if (c.isGameOver()) return { cp: 0, win: 50, text: '½', terminal: c.isStalemate() ? 'stalemate' : 'draw' };
  return null;
}


// Évaluation complète d'une position à partir des lignes du moteur.
export function linesToEval(lines, turn) {
  if (!lines[1]) return null;
  const ev = toEval(lines[1], turn);
  ev.best = lines[1].pv[0];
  ev.pv = lines[1].pv.slice(0, 8);
  if (lines[2]) ev.second = toEval(lines[2], turn);
  return ev;
}

export const evalKey = (depth, fen) => 'ev:' + depth + ':' + fen;

// Plusieurs moteurs en parallèle : un par coeur disponible (plafonné).
export function poolSize(max) {
  const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
  return Math.max(1, Math.min(max || 6, cores - 1));
}

export class EnginePool {
  constructor(n, hash) { this.engines = Array.from({ length: n }, () => new Engine(hash || 16)); }
  stop() { this.engines.forEach((e) => e.stop()); }
  // Exécute task(engine, item) sur tous les items, en parallèle. alive() permet d'annuler.
  async run(items, task, alive) {
    let next = 0;
    await Promise.all(this.engines.map(async (eng) => {
      while (next < items.length && alive()) {
        const item = items[next++];
        await task(eng, item);
      }
    }));
  }
}
