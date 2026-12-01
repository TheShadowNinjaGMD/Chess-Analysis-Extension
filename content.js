// Ajoute un bouton "Bilan gratuit" dans la fenêtre de fin de partie de chess.com.
// Le clic ouvre le bilan de l'extension (review.html) dans un nouvel onglet.
(() => {
  const RE = /\/game\/(?:(live|daily)\/)?(\d+)/;
  const LABEL = 'Chess Review';
  const PAGES = /^\/(game|play|analysis|daily|live|events|variants)(\/|$)/;

  // Fenêtre de fin de partie : version actuelle ("v6"), puis l'ancienne.
  // `after` désigne leur bouton de bilan : le nôtre se place juste en dessous.
  // Talks to the extension without ever throwing. After the extension is reloaded or
  // updated, this old copy of the script stays in the page but can't reach it anymore.
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; } };
  function quiet(fn) {
    if (!alive()) return false;
    try { const p = fn(); if (p && typeof p.catch === 'function') p.catch(() => {}); return true; } catch (e) { return false; }
  }

  const SLOTS = [
    { box: '.game-over-modal-shell-buttons', after: '[class*="game-over-primary-cta"]' },
    { box: '.game-over-buttons-component', after: '[class*="game-over-review-button"]' },
  ];

  function current() {
    const m = location.pathname.match(RE);
    if (m) return { type: m[1] || null, id: m[2] };
    if (PAGES.test(location.pathname) && document.querySelector('wc-chess-board, chess-board')) {
      return { type: null, id: null };
    }
    return null;
  }

  // Demande la partie au script de page (page.js).
  function boardPgn() {
    return new Promise((res) => {
      const t = setTimeout(() => { window.removeEventListener('message', on); res(null); }, 1200);
      function on(e) {
        if (e.source !== window || !e.data || e.data.source !== 'chess-analyzer-page') return;
        clearTimeout(t);
        window.removeEventListener('message', on);
        res(e.data);
      }
      window.addEventListener('message', on);
      window.postMessage({ source: 'chess-analyzer', type: 'get-pgn' }, location.origin);
    });
  }

  async function fetchGame(type, id) {
    const kinds = type ? [type] : ['live', 'daily'];
    for (const k of kinds) {
      try {
        const r = await fetch(`/callback/${k}/game/${id}`, { credentials: 'include' });
        if (!r.ok) continue;
        const j = await r.json();
        if (j && j.game) return j;
      } catch (e) {
        /* on essaie le type suivant */
      }
    }
    return null;
  }

  // Secours : lecture des coups affichés dans la liste de la page.
  function scrapeMoves() {
    const nodes = document.querySelectorAll(
      'wc-simple-move-list .node, .move-list .node, .main-line-row .node'
    );
    const sans = [];
    nodes.forEach((n) => {
      const fig = n.querySelector('[data-figurine]');
      const txt = (n.textContent || '').trim();
      const san = (fig ? fig.getAttribute('data-figurine') : '') + txt;
      if (/^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?|O-O(-O)?)[+#]?$/.test(san)) sans.push(san);
    });
    return sans;
  }

  // The user's board and pieces on chess.com, so the review looks the same.
  function readTheme() {
    const b = document.querySelector('wc-chess-board');
    if (!b) return null;
    const url = (v) => (String(v || '').match(/url\("?([^")]+)"?\)/) || [])[1] || null;
    const t = {};
    const bg = url(getComputedStyle(b).backgroundImage);
    if (bg && /^https:\/\//.test(bg)) t.board = bg;
    const p = b.querySelector('.piece');
    const pu = p && url(getComputedStyle(p).backgroundImage);
    if (pu && /\/[wb][pnbrqk]\.png/.test(pu)) t.pieces = pu.replace(/\/[wb][pnbrqk]\.png.*$/, '/{p}.png');
    const onLight = b.querySelector('svg.coordinates .coordinate-light');
    const onDark = b.querySelector('svg.coordinates .coordinate-dark');
    if (onLight && onDark) { t.dark = getComputedStyle(onLight).fill; t.light = getComputedStyle(onDark).fill; }
    return Object.keys(t).length ? t : null;
  }

  async function onClick(btn) {
    const cur = current() || { type: null, id: null };
    const label = btn.querySelector('.ca-label');
    // The extension was reloaded or updated: this old copy of the script can't talk to it anymore.
    if (!alive()) { label.textContent = 'Refresh the page'; return; }
    label.textContent = 'Loading…';
    btn.disabled = true;
    const payload = { id: cur.id || 'local_' + Date.now(), url: location.href };
    const j = cur.id ? await fetchGame(cur.type, cur.id) : null;
    if (j) {
      payload.moveList = j.game.moveList || null;
      payload.pgn = j.game.pgn || null;
      payload.pgnHeaders = j.game.pgnHeaders || null;
      payload.moveTimestamps = j.game.moveTimestamps || null;
      payload.baseTime = j.game.baseTime1 || null;
      payload.increment = j.game.timeIncrement1 || null;
      const bottom = j.players && j.players.bottom;
      if (bottom && bottom.color) payload.bottomColor = String(bottom.color)[0].toLowerCase();
    }
    const theme = readTheme();
    if (theme) { payload.theme = theme; quiet(() => chrome.storage.local.set({ boardTheme: theme })); }
    const bp = await boardPgn();
    if (bp && bp.username) payload.username = bp.username;
    if (bp) {
      if (!payload.bottomColor) payload.bottomColor = bp.flipped ? 'b' : 'w';
      if (!payload.moveList && !payload.pgn && bp.pgn && /\d\.\s/.test(bp.pgn)) payload.pgn = bp.pgn;
    }
    if (!payload.moveList && !payload.pgn) {
      const sans = scrapeMoves();
      if (sans.length) payload.sanMoves = sans;
    }
    if (!quiet(() => chrome.runtime.sendMessage({ type: 'open-review', payload }))) {
      label.textContent = 'Refresh the page';
      btn.disabled = false;
      return;
    }
    label.textContent = LABEL;
    btn.disabled = false;
  }

  /* ------------------------------------------------------------------ */
  /* Le bouton : identité propre (bleu nuit + or), pour ne pas se          */
  /* confondre avec les boutons verts de chess.com.                        */
  /* ------------------------------------------------------------------ */
  const ICON =
    '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">' +
    '<circle cx="10.5" cy="10.5" r="6.6" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
    '<line x1="15.4" y1="15.4" x2="20.5" y2="20.5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M10.5 6.6l1.15 2.45 2.65.3-1.98 1.8.56 2.62-2.38-1.36-2.38 1.36.56-2.62-1.98-1.8 2.65-.3z" fill="currentColor"/>' +
    '</svg>';

  function injectStyle() {
    if (document.getElementById('ca-style')) return;
    const st = document.createElement('style');
    st.id = 'ca-style';
    st.textContent = `
      .ca-review-btn {
        --ca-gold: #F5C451;
        --ca-gold-hi: #FFD877;
        box-sizing: border-box;
        display: flex; align-items: center; justify-content: center; gap: 12px;
        min-width: 0; max-width: 100%;
        padding: 0 16px;
        border: 1px solid rgba(245, 196, 81, .55);
        border-radius: 10px;
        background: linear-gradient(180deg, #1E2A4A 0%, #14203A 100%);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08), 0 2px 0 #0B1426, 0 6px 16px rgba(10, 20, 45, .45);
        color: var(--ca-gold);
        font-family: var(--font-family-heading, "Chess Sans", "Segoe UI", system-ui, sans-serif);
        font-weight: 800; line-height: 1; letter-spacing: .2px;
        text-shadow: 0 1px 0 rgba(0, 0, 0, .35);
        white-space: nowrap; overflow: hidden;
        cursor: pointer;
        transition: border-color .15s ease, box-shadow .15s ease, transform .15s ease, color .15s ease;
      }
      .ca-review-btn svg { flex: none; }
      .ca-review-btn .ca-label { overflow: hidden; text-overflow: ellipsis; }
      .ca-review-btn:hover {
        color: var(--ca-gold-hi);
        border-color: var(--ca-gold);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, .1), 0 2px 0 #0B1426, 0 8px 22px rgba(245, 196, 81, .18);
      }
      .ca-review-btn:active { transform: translateY(1px); }
      .ca-review-btn:focus-visible { outline: 2px solid var(--ca-gold); outline-offset: 2px; }
      .ca-review-btn:disabled { cursor: progress; opacity: .8; }
      .ca-aborted-note {
        display: flex; align-items: center; justify-content: center; gap: 10px;
        margin: 4px 16px 0; padding: 10px 14px;
        border-radius: 10px; border: 1px dashed rgba(245, 196, 81, .35);
        color: rgba(245, 196, 81, .9); background: rgba(20, 32, 58, .35);
        font-family: var(--font-family-body, "Segoe UI", system-ui, sans-serif);
        font-size: 13px; line-height: 1.4; text-align: left;
      }
      .ca-aborted-note svg { flex: none; width: 20px; height: 20px; opacity: .85; }
      @media (prefers-reduced-motion: reduce) { .ca-review-btn { transition: none; } }
    `;
    document.head.appendChild(st);
  }

  function build() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ca-review-btn';
    btn.title = 'Analyze this game with Stockfish (Chess Analyzer)';
    btn.innerHTML = ICON + '<span class="ca-label">' + LABEL + '</span>';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();               // leur fenêtre ne doit pas traiter ce clic
      onClick(btn);
    });
    return btn;
  }

  /* Même gabarit que leur bouton de bilan : même hauteur, même largeur,
     mêmes marges. Rien ne déborde de la fenêtre. */
  function fitTo(btn, ref) {
    const r = ref.getBoundingClientRect();
    if (!r.width) return;
    const cs = getComputedStyle(ref);
    btn.style.width = r.width + 'px';
    btn.style.height = r.height + 'px';
    btn.style.marginLeft = cs.marginLeft;
    btn.style.marginRight = cs.marginRight;
    btn.style.alignSelf = 'center';
    btn.style.fontSize = cs.fontSize;
  }

  // Aborted game (no moves played): nothing to review, so no button, just a small wink.
  const ABORTED = '[class*="game-over-modal-header-is-v6-aborted"], .game-over-aborted-body-component, [class*="aborted"] .game-over-modal-title-component';
  function mountAborted(box) {
    const old = box.querySelector('.ca-review-btn');
    if (old) old.remove();
    if (box.querySelector('.ca-aborted-note')) return;
    injectStyle();
    const note = document.createElement('div');
    note.className = 'ca-aborted-note';
    note.innerHTML = ICON + '<span>No review this time: your opponent left before the battle began. Chess Analyzer will be ready for the next one.</span>';
    box.appendChild(note);
  }

  function mount() {
    for (const slot of SLOTS) {
      const box = document.querySelector(slot.box);
      if (!box) continue;
      const modal = box.closest('.game-over-modal-shell-content, .board-modal-component') || document;
      if (modal.querySelector(ABORTED)) { mountAborted(box); return; }
      const note = box.querySelector('.ca-aborted-note');
      if (note) note.remove();
      let btn = box.querySelector('.ca-review-btn');
      // Their review button, or failing that their main button, gives our size and place
      const ref = box.querySelector(slot.after) || box.querySelector('button[class*="cc-button-primary"], [class*="cc-button-primary"]');
      if (!btn) {
        injectStyle();
        btn = build();
        if (ref && ref.parentElement === box) box.insertBefore(btn, ref.nextSibling);
        else box.appendChild(btn);
      }
      if (ref) fitTo(btn, ref);
      return;                            // un seul bouton, à un seul endroit
    }
  }

  // Pré-analyse : pendant la partie contre un robot, sinon seulement une fois la partie terminée.
  let lastSent = '';
  async function preAnalyse() {
    if (!alive()) { clearInterval(preTimer); return; }
    if (!current() || document.hidden) return;
    const bp = await boardPgn();
    if (!bp || !bp.pgn) return;
    const body = bp.pgn.split(/\n\s*\n/).pop().trim();
    if (!/\d\.\s/.test(body) || body === lastSent) return;
    const result = (bp.pgn.match(/\[Result "([^"]*)"\]/) || [])[1] || '*';
    const isBot = location.pathname.startsWith('/play/computer');
    const finished = result !== '*';
    if (!isBot && !finished) return;
    lastSent = body;
    quiet(() => chrome.runtime.sendMessage({ type: 'pre', pgn: bp.pgn }));
  }

  // La fenêtre de fin de partie est rendue par Vue : elle arrive après coup
  // et peut se recomposer ; on se recale à chaque changement.
  let pending = null;
  new MutationObserver(() => {
    if (pending) return;
    pending = setTimeout(() => { pending = null; mount(); }, 150);
  }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', mount);

  mount();
  const preTimer = setInterval(preAnalyse, 2000); // chess.com change de page sans rechargement
})();
