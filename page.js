// Tourne dans la page chess.com : lit la partie affichée sur l'échiquier.
(() => {
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'chess-analyzer' || e.data.type !== 'get-pgn') return;
    const out = { source: 'chess-analyzer-page', type: 'pgn', pgn: null, flipped: false };
    try {
      const b = document.querySelector('wc-chess-board, chess-board');
      const g = b && b.game;
      if (g) {
        out.pgn = String(g.getPGN());
        const o = g.getOptions ? g.getOptions() : null;
        out.flipped = !!(o && o.flipped);
      }
    } catch (x) { /* partie illisible */ }
    try {
      const u = window.context && window.context.user && window.context.user.username;
      if (u) out.username = String(u);
    } catch (x) { /* not logged in */ }
    window.postMessage(out, location.origin);
  });
})();
