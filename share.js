// "Share my game": draws a 1200x630 card (Reddit / Discord / X friendly) with the key moment,
// the accuracy and Gambit, then lets the player copy or download it. Everything stays local.
const W = 1200, H = 630;
const LIGHT = '#EBECD0', DARK = '#739552';
let PIECES = null;

async function pieceImages() {
  if (PIECES) return PIECES;
  PIECES = {};
  const css = await (await fetch('pieces.css')).text();
  const re = /\.pc\.([wb][pnbrqk])\{background-image:url\('([^']+)'\)/g;
  const jobs = [];
  let m;
  while ((m = re.exec(css))) {
    const key = m[1];
    jobs.push(loadImg(m[2]).then((img) => { PIECES[key] = img; }));
  }
  await Promise.all(jobs);
  return PIECES;
}
function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
function rr(x, ctx, a, b, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(a + r, b); ctx.arcTo(a + w, b, a + w, b + h, r); ctx.arcTo(a + w, b + h, a, b + h, r);
  ctx.arcTo(a, b + h, a, b, r); ctx.arcTo(a, b, a + w, b, r); ctx.closePath();
}

// d: { fen, from, to, white (orientation), cls: {sym,color,label}|null, title, sub, acc, accColor, perf,
//      counts: [{label,sym,color,n}], players, mood }
export async function drawCard(d) {
  const P = await pieceImages();
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  // background
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#0E1528'); g.addColorStop(1, '#1B2747');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(900, 120, 10, 900, 120, 520);
  glow.addColorStop(0, 'rgba(245,196,81,.16)'); glow.addColorStop(1, 'rgba(245,196,81,0)');
  x.fillStyle = glow; x.fillRect(0, 0, W, H);

  // board
  const S = 62, BX = 50, BY = (H - S * 8) / 2;
  x.save();
  rr(0, x, BX, BY, S * 8, S * 8, 14); x.clip();
  const rows = d.fen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const dr = d.white ? r : 7 - r, df = d.white ? f : 7 - f;
      x.fillStyle = (r + f) % 2 ? DARK : LIGHT;
      x.fillRect(BX + df * S, BY + dr * S, S, S);
    }
  }
  const sqXY = (sq) => { const f = sq.charCodeAt(0) - 97, r = 8 - +sq[1]; return [BX + (d.white ? f : 7 - f) * S, BY + (d.white ? r : 7 - r) * S]; };
  if (d.from && d.to) {
    x.fillStyle = (d.cls ? d.cls.color : '#F5C451') + '88';
    [d.from, d.to].forEach((sq) => { const [a, b] = sqXY(sq); x.fillRect(a, b, S, S); });
  }
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      const key = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase();
      const sq = 'abcdefgh'[f] + (8 - r);
      const [a, b] = sqXY(sq);
      if (P[key]) x.drawImage(P[key], a, b, S, S);
      f++;
    }
  });
  x.restore();
  if (d.to && d.cls) {
    const [a, b] = sqXY(d.to);
    const cx = Math.min(a + S - 4, BX + S * 8 - 18), cy = Math.max(b + 4, BY + 18);
    x.fillStyle = d.cls.color; x.beginPath(); x.arc(cx, cy, 17, 0, 7); x.fill();
    x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#fff'; x.font = '800 16px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(d.cls.sym, cx, cy + 1);
  }

  // right column
  const RX = 600;
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  try { const gimg = await loadImg(`mascot/${d.mood}.webp`); x.drawImage(gimg, W - 230, 40, 190, 190); } catch (e) { /* no mascot */ }
  x.fillStyle = d.cls ? d.cls.color : '#F5C451';
  x.font = '700 22px "Segoe UI", system-ui, sans-serif';
  x.fillText(d.kicker, RX, 100);
  x.fillStyle = '#F3F5FA';
  const maxW = W - 250 - RX;
  let fs = 54;
  const setF = () => { x.font = `800 ${fs}px "Segoe UI", system-ui, sans-serif`; };
  setF();
  while (fs > 34 && x.measureText(d.title).width > maxW) { fs -= 2; setF(); }
  if (x.measureText(d.title).width <= maxW) x.fillText(d.title, RX, 160);
  else { fs = 36; setF(); wrap(x, d.title, RX, 146, maxW, 42); }
  x.fillStyle = '#A9B4CC';
  x.font = '500 24px "Segoe UI", system-ui, sans-serif';
  x.fillText(d.sub, RX, 230);

  // accuracy + rating
  x.fillStyle = 'rgba(255,255,255,.05)'; rr(0, x, RX, 270, 260, 130, 18); x.fill();
  x.fillStyle = 'rgba(255,255,255,.05)'; rr(0, x, RX + 280, 270, 260, 130, 18); x.fill();
  x.fillStyle = '#A9B4CC'; x.font = '600 20px "Segoe UI", system-ui, sans-serif';
  x.fillText('Accuracy', RX + 24, 306); x.fillText('Game rating', RX + 304, 306);
  x.font = '800 60px "Segoe UI", system-ui, sans-serif';
  x.fillStyle = d.accColor; x.fillText(d.acc, RX + 24, 376);
  x.fillStyle = '#F5C451'; x.fillText(d.perf, RX + 304, 376);

  // counts
  let cx = RX;
  d.counts.forEach((c) => {
    x.font = '700 22px "Segoe UI", system-ui, sans-serif';
    const lab = `${c.n} ${c.label}`;
    const w = 44 + x.measureText(lab).width + 16;
    if (cx + w > W - 40) return;
    x.fillStyle = 'rgba(255,255,255,.06)'; rr(0, x, cx, 428, w, 44, 22); x.fill();
    x.fillStyle = c.color; x.beginPath(); x.arc(cx + 22, 450, 13, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = '800 13px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(c.sym, cx + 22, 451);
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.fillStyle = '#F3F5FA'; x.font = '700 22px "Segoe UI", system-ui, sans-serif';
    x.fillText(lab, cx + 42, 458);
    cx += w + 10;
  });

  x.fillStyle = '#7E8BA8'; x.font = '500 20px "Segoe UI", system-ui, sans-serif';
  x.fillText(d.players, RX, 518);

  // footer brand
  x.fillStyle = 'rgba(245,196,81,.9)'; rr(0, x, RX, 548, 4, 34, 2); x.fill();
  try { const ic = await loadImg('icons/icon48.png'); x.drawImage(ic, RX + 16, 549, 32, 32); } catch (e) { /* no icon */ }
  x.fillStyle = '#F3F5FA'; x.font = '700 22px "Segoe UI", system-ui, sans-serif';
  x.fillText('Chess Analyzer', RX + 58, 573);
  const bw = x.measureText('Chess Analyzer').width;
  x.fillStyle = '#7E8BA8'; x.font = '500 20px "Segoe UI", system-ui, sans-serif';
  x.fillText('· chess game review, Chrome extension', RX + 66 + bw, 573);
  return cv;
}
function wrap(x, text, a, b, maxW, lh) {
  const words = text.split(' ');
  let line = '', y = b, n = 0;
  words.forEach((w) => {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > maxW && line && n < 1) { x.fillText(line, a, y); y += lh; n++; line = w; } else line = t;
  });
  x.fillText(line, a, y);
}

const ICO = {
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
};

export async function openShare(d, toast) {
  let dlg = document.getElementById('share-dlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'share-dlg';
    dlg.className = 'share-dlg';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }
  dlg.innerHTML = '<div class="sh-load">Drawing your card…</div>';
  dlg.showModal();
  const cv = await drawCard(d);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const url = URL.createObjectURL(blob);
  dlg.innerHTML = `<div class="sh-head"><b>Share your game</b><button class="sh-x" aria-label="Close">×</button></div>
    <img class="sh-img" src="${url}" alt="Your game card">
    <div class="sh-act"><button class="primary" data-sh="copy">${ICO.copy}Copy image</button><button data-sh="dl">${ICO.dl}Download</button></div>
    <p class="sh-tip">Paste it on Reddit, Discord or X. Your friends will want their own review!</p>`;
  dlg.querySelector('.sh-x').onclick = () => dlg.close();
  dlg.querySelector('[data-sh="copy"]').onclick = async () => {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Image copied. Paste it anywhere!'); } catch (e) { toast('Could not copy. Use Download instead.'); }
  };
  dlg.querySelector('[data-sh="dl"]').onclick = () => {
    const a = document.createElement('a');
    a.href = url; a.download = 'my-chess-game.png';
    a.click();
  };
}
