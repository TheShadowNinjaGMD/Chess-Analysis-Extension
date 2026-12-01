// Décodage du format compact de liste de coups (2 caractères par coup).
const ALPHA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const FILES = 'abcdefgh';
const sq = (i) => FILES[i % 8] + (Math.floor(i / 8) + 1);

export function decodeTcn(str) {
  const moves = [];
  for (let i = 0; i + 1 < str.length; i += 2) {
    const a = ALPHA.indexOf(str[i]);
    let b = ALPHA.indexOf(str[i + 1]);
    if (a < 0 || b < 0 || a > 63) continue; // coups de variantes non gérés
    const mv = { from: sq(a) };
    if (b > 63) {
      mv.promotion = 'qnrbkp'[Math.floor((b - 64) / 3)];
      b = a + (a < 16 ? -8 : 8) + ((b - 64) % 3) - 1;
    }
    mv.to = sq(b);
    moves.push(mv);
  }
  return moves;
}
