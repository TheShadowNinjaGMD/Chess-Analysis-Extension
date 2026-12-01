// Three key ideas per opening family, for each side. Short, practical, club level.
// Keys are opening family names as in openings.json (the part before ":").
export const IDEAS = {
  'Italian Game': {
    w: ['Aim your bishop at f7, the weakest square in Black\'s camp.', 'Build the center slowly with c3 and d4 (or d3), then castle.', 'Against ...Nf6, watch for Ng5 ideas hitting f7.'],
    b: ['Develop fast: ...Nf6 or ...Bc5, then castle.', 'Don\'t let Ng5 hit f7 for free: keep it covered or castle.', 'If White plays c3 and d4, take on d4 or keep your pawn on e5 firmly.'],
  },
  'Ruy Lopez': {
    w: ['Your bishop pressures the knight that defends e5.', 'Castle, play Re1, then prepare c3 and d4.', 'Don\'t grab on e5 too early: the pawn is often protected tactically.'],
    b: ['Ask the bishop with ...a6 and ...b5 to gain space.', 'Keep your e5 pawn solid with ...d6 or ...Be7.', 'Castle quickly: the e-file opens fast in this opening.'],
  },
  'Sicilian Defense': {
    w: ['Open the center with d4 and use your lead in development.', 'Your knight on d4 is a target: keep it supported.', 'Attack on the kingside with f4/f5 or g4 ideas.'],
    b: ['Trade your c-pawn for White\'s d-pawn: you get two central pawns.', 'Your counterplay is on the queenside: the half-open c-file, ...b5.', 'Don\'t delay castling when White\'s pawns start rolling.'],
  },
  'French Defense': {
    w: ['Your pawn on e5 gives you space on the kingside: attack there.', 'Support d4 with c3 and Nf3: Black will hit it with ...c5.', 'Black\'s light-squared bishop is bad: don\'t let it get traded easily.'],
    b: ['Strike the center with ...c5 and ...f6.', 'Your problem piece is the c8 bishop: find it a job (...b6 and ...Ba6 or ...Bd7).', 'Pressure d4 with ...Nc6, ...Qb6 and ...Nf5.'],
  },
  'Caro-Kann Defense': {
    w: ['Grab space with e5 and play on the kingside.', 'Use your development lead before Black untangles.', 'Against ...Bf5, harass the bishop with Ng3 or h4.'],
    b: ['Get your light-squared bishop out (...Bf5 or ...Bg4) before ...e6.', 'Your structure is solid: no rush, trade pieces and play a good endgame.', 'Hit White\'s center with ...c5 when it is overextended.'],
  },
  'Scandinavian Defense': {
    w: ['Gain time by chasing the queen with Nc3.', 'Take the center with d4 and develop fast.', 'Don\'t overextend: Black\'s position is solid.'],
    b: ['After ...Qxd5, put your queen on a5 or d6, out of reach.', 'Develop the c8 bishop before ...e6.', 'Castle, then challenge the center with ...c6 and ...e6.'],
  },
  'Alekhine Defense': {
    w: ['Your pawns gain space by chasing the knight. Don\'t overextend.', 'Keep the pawns supported: they become targets later.', 'Develop quickly while Black\'s knight wanders.'],
    b: ['Lure White\'s pawns forward, then attack them.', 'Hit the center with ...d6 and ...c5.', 'Don\'t move the knight more than needed.'],
  },
  'Pirc Defense': {
    w: ['Build a big center with e4, d4 and maybe f4.', 'Attack the king with Be3, Qd2 and h4-h5.', 'Keep the center closed until your attack is ready.'],
    b: ['Let White take the center, then hit it with ...e5 or ...c5.', 'Your bishop on g7 is your best piece: keep the long diagonal open.', 'Castle early and keep pieces near your king.'],
  },
  'Modern Defense': {
    w: ['Take the full center: e4 and d4, maybe c4.', 'Aim for Be3, Qd2 and Bh6 to trade the g7 bishop.', 'Don\'t rush: Black will try to undermine you.'],
    b: ['Fianchetto, let White build, then strike with ...c5 or ...e5.', 'Your g7 bishop is the key: keep it.', 'Flexibility is your weapon: keep options open.'],
  },
  'Petrov\'s Defense': {
    w: ['After Nxe5, don\'t let Black copy you blindly: Qe2 traps the copycat.', 'Play for a small lead in development.', 'Castle, Re1, and pressure the e-file.'],
    b: ['Don\'t copy White with ...Nxe4 too early: play ...d6 first.', 'Aim for symmetrical, solid development.', 'Castle and contest the e-file.'],
  },
  'Philidor Defense': {
    w: ['Push d4 and take the center.', 'Your pieces get freer squares: develop and castle.', 'Look for pressure on f7 with Bc4.'],
    b: ['Keep the e5 pawn: ...Nd7 and ...Be7.', 'Your position is cramped: free it with ...c6 and ...b5 or ...exd4.', 'Castle before opening the center.'],
  },
  'Scotch Game': {
    w: ['Open the center right away with d4.', 'Your knight on d4 is strong: don\'t let it get traded for free.', 'Develop fast and castle.'],
    b: ['Hit the d4 knight with ...Bc5 or ...Nf6.', 'Develop quickly: the center is open.', 'Watch for Nxc6 breaking your pawns.'],
  },
  'Four Knights Game': {
    w: ['Develop with Bb5 or Bc4, then castle.', 'A quiet opening: play for small advantages.', 'Watch for ...Nd4 tricks.'],
    b: ['Mirror White\'s development, then break with ...d5.', 'The ...Nd4 jump is a key idea.', 'Castle before the center opens.'],
  },
  'Vienna Game': {
    w: ['Prepare f4 to attack e5.', 'Your bishop belongs on c4 aiming at f7.', 'Castle quickly once the f-file opens.'],
    b: ['Hit back in the center with ...d5 when you can.', 'Develop with ...Nf6 and ...Bc5.', 'Watch for f4: answer with ...d5 or ...exf4.'],
  },
  'Bishop\'s Opening': {
    w: ['Aim at f7 with Bc4.', 'Flexible: you can transpose to the Italian or the Vienna.', 'Push d3, Nf3 and castle.'],
    b: ['Develop ...Nf6 and hit e4.', 'Strike with ...d5 to blunt the bishop.', 'Castle quickly.'],
  },
  'King\'s Gambit Accepted': {
    w: ['You gave a pawn for the center and a quick attack on f7.', 'Develop with Nf3, Bc4 and castle: the f-file is yours.', 'Win back the f4 pawn when you can.'],
    b: ['Keep the extra pawn with ...g5, or give it back with ...d5 for easy play.', 'Watch your f7 square and your king.', 'Develop fast: don\'t get greedy.'],
  },
  'King\'s Gambit Declined': {
    w: ['Your f-pawn gives you play on the f-file.', 'Develop and castle, then take on e5 when it helps.', 'Watch the a7-g1 diagonal for your king.'],
    b: ['...Bc5 stops White from castling short easily.', 'Develop and keep it simple.', 'Strike with ...d5 when possible.'],
  },
  'King\'s Pawn Game': {
    w: ['Take the center, develop knights before bishops.', 'Castle early.', 'Don\'t bring the queen out too soon.'],
    b: ['Fight for the center with your pawns.', 'Develop and castle quickly.', 'Don\'t move the same piece twice.'],
  },
  'Center Game': {
    w: ['After Qxd4, move the queen again with tempo: Qe3.', 'Castle long and attack.', 'Develop quickly or your queen gets chased.'],
    b: ['Chase the queen with ...Nc6: you gain time.', 'Develop and castle fast.', 'Open the center while White\'s queen is exposed.'],
  },
  'Ponziani Opening': {
    w: ['Build a center with c3 and d4.', 'Watch out for ...d5 hitting e4.', 'Develop the knight to d2 or a3, not c3.'],
    b: ['Strike with ...d5 or ...Nf6 right away.', 'Use the moment White spends on c3.', 'Develop and castle.'],
  },
  'Queen\'s Gambit Declined': {
    w: ['Pressure d5 with c4, Nc3 and Bg5.', 'The minority attack (b4-b5) is a key plan.', 'Black\'s c8 bishop is often a problem for them.'],
    b: ['Hold d5 firmly with ...e6, ...Nf6 and ...Be7.', 'Free your position with ...c5 or ...e5.', 'Find a job for the c8 bishop.'],
  },
  'Queen\'s Gambit Accepted': {
    w: ['Win the c4 pawn back easily with e3 and Bxc4.', 'Use your central pawns: e4 is the goal.', 'Your bishop on c4 is active.'],
    b: ['Don\'t try to keep the pawn: develop instead.', 'Hit back with ...c5 and ...e6.', 'Your play is on the queenside with ...a6 and ...b5.'],
  },
  'Slav Defense': {
    w: ['Pressure d5 and prepare e4.', 'Watch for ...dxc4 then ...b5 to keep the pawn: answer with a4.', 'Develop with Nc3, Nf3 and e3.'],
    b: ['Support d5 with ...c6 and keep the c8 bishop free (...Bf5).', 'Solid structure: aim for a safe position.', 'Take on c4 at the right moment.'],
  },
  'Semi-Slav Defense': {
    w: ['Black\'s structure is solid: pressure with Bg5 or Qc2.', 'Prepare e4 to open the center.', 'Watch for ...dxc4 and ...b5 tricks.'],
    b: ['Your setup is rock solid: ...c6, ...d5, ...e6.', 'Break with ...e5 or ...c5.', 'Find a job for the c8 bishop.'],
  },
  'Queen\'s Pawn Game': {
    w: ['Build a solid setup: d4, Nf3, Bf4 or e3.', 'Castle and expand with c4 or e4.', 'Don\'t move the same piece twice in the opening.'],
    b: ['Contest the center with ...d5 or ...Nf6.', 'Develop and castle.', 'Break with ...c5 or ...e5 when ready.'],
  },
  'Indian Defense': {
    w: ['Take the center with c4 and Nc3.', 'Choose your setup calmly: Black is flexible.', 'Develop and castle.'],
    b: ['Control e4 with ...Nf6.', 'Decide your setup: ...g6, ...e6 or ...b6.', 'Castle early.'],
  },
  'King\'s Indian Defense': {
    w: ['Grab the center: c4, Nc3, e4 and d4.', 'Your play is on the queenside (c5).', 'Prepare for Black\'s kingside attack: keep pieces near your king.'],
    b: ['Fianchetto, castle, then strike with ...e5.', 'Your play is on the kingside: ...f5 and ...f4.', 'Keep your g7 bishop: it is your best piece.'],
  },
  'Nimzo-Indian Defense': {
    w: ['Don\'t fear doubled pawns after ...Bxc3: your bishops pair matters.', 'Qc2 avoids doubled pawns.', 'Prepare e4.'],
    b: ['Pin the c3 knight to stop e4.', 'Trade on c3 when it damages White\'s pawns.', 'Play against the c4 pawn.'],
  },
  'Queen\'s Indian Defense': {
    w: ['Fianchetto your bishop with g3 to fight the long diagonal.', 'Play for e4.', 'Your center gives you space.'],
    b: ['Fight for e4 with ...b6 and ...Bb7.', 'Solid and flexible: castle and wait for a break.', '...c5 or ...d5 at the right moment.'],
  },
  'Grünfeld Defense': {
    w: ['Take the big center with e4 and keep it.', 'Your center will be attacked: support d4 with Be3 and Nf3.', 'Don\'t let the g7 bishop take over.'],
    b: ['Let White build the center, then hit it with ...c5 and ...Nc6.', 'The g7 bishop hits d4: that\'s your plan.', 'Trade knights on c3 to open the long diagonal.'],
  },
  'Benoni Defense': {
    w: ['Your space advantage is big: push e4 and e5.', 'Stop ...b5 with a4.', 'Use the e5 break to open the center.'],
    b: ['Your play is ...b5 on the queenside.', 'The g7 bishop is key.', 'Watch for the e5 break.'],
  },
  'Dutch Defense': {
    w: ['Play g3 and Bg2 to fight for e4.', 'The e4 break is your plan.', 'Watch Black\'s kingside attack.'],
    b: ['...f5 controls e4: keep it.', 'Your kingside attack is with ...Qe8-h5.', 'Castle and don\'t open your king too much.'],
  },
  'English Opening': {
    w: ['Control d5 with c4 and Nc3.', 'Fianchetto with g3 and Bg2.', 'Expand on the queenside with b4.'],
    b: ['Take the center with ...e5 (a reversed Sicilian).', 'Develop calmly, castle.', 'Watch the long diagonal of the g2 bishop.'],
  },
  'Zukertort Opening': {
    w: ['Flexible: Nf3 keeps all options.', 'Choose a solid setup: d4 with Bf4, or g3 and Bg2.', 'Castle early.'],
    b: ['Take the center with ...d5.', 'Develop and castle.', 'Don\'t let White get e4 for free.'],
  },
  'Réti Opening': {
    w: ['Pressure d5 with c4.', 'Fianchetto with g3 and Bg2.', 'Hit the center from the sides.'],
    b: ['Hold d5 with ...c6 or ...e6.', 'Develop calmly.', 'Don\'t overextend in the center.'],
  },
  'Catalan Opening': {
    w: ['Your g2 bishop pressures the long diagonal.', 'Win back the c4 pawn calmly.', 'Play on the queenside.'],
    b: ['Take on c4 and hold it, or play solid with ...c6.', 'Free your c8 bishop.', 'Castle early.'],
  },
  'Bird Opening': {
    w: ['f4 controls e5.', 'Fianchetto your queenside bishop (b3, Bb2).', 'Castle and attack on the kingside.'],
    b: ['From\'s Gambit (...e5) is a sharp try.', 'Develop and play ...d5.', 'Watch the e5 square.'],
  },
  'Nimzowitsch Defense': {
    w: ['Take the center: d4.', 'Develop fast.', 'Push d5 to chase the c6 knight.'],
    b: ['Pressure d4 with ...Nc6.', 'Strike with ...e5 or ...d5.', 'Castle before the center opens.'],
  },
  'Englund Gambit': {
    w: ['Don\'t get greedy: develop and return material if needed.', 'Watch for ...Qb4+ tricks.', 'Bf4 or Nf3 keeps things solid.'],
    b: ['Your gambit is risky: develop fast.', 'Watch for traps.', 'If White is careful, you are a pawn down.'],
  },
  'Blackmar-Diemer Gambit': {
    w: ['You give a pawn for fast development.', 'Open the f-file and attack.', 'Castle and bring everything.'],
    b: ['Keep the extra pawn safely.', 'Develop and castle.', 'Trade pieces to blunt the attack.'],
  },
  'Trompowsky Attack': {
    w: ['Bg5 hits the f6 knight.', 'Trade if it doubles Black\'s pawns.', 'Develop calmly.'],
    b: ['...Ne4 or ...e6 are simple answers.', 'Don\'t fear doubled pawns.', 'Castle.'],
  },
  'Van Geet Opening': {
    w: ['Nc3 supports e4.', 'Transpose to a familiar setup.', 'Develop calmly.'],
    b: ['Take the center: ...d5 or ...e5.', 'Develop and castle.', 'Keep it simple.'],
  },
  'Polish Opening': {
    w: ['b4 grabs queenside space.', 'Fianchetto with Bb2.', 'Watch your b4 pawn.'],
    b: ['Attack b4 with ...e5 and ...Bxb4.', 'Take the center.', 'Develop and castle.'],
  },
  'Hungarian Opening': {
    w: ['g3 and Bg2 control the long diagonal.', 'Flexible setup.', 'Castle early.'],
    b: ['Take the center.', 'Develop calmly.', 'Castle.'],
  },
  'King\'s Indian Attack': {
    w: ['Fianchetto, castle, then play e4.', 'Your attack is on the kingside: e5, Re1, h4.', 'Solid, works against everything.'],
    b: ['Expand on the queenside.', 'Fight for e5.', 'Castle and watch your kingside.'],
  },
};

const GENERIC = {
  w: ['Take the center with your pawns.', 'Develop knights and bishops, then castle.', 'Don\'t move the same piece twice without a reason.'],
  b: ['Fight for the center, don\'t just copy White.', 'Develop quickly and castle.', 'Watch your f7 square in the first moves.'],
};
export function ideasFor(family, color) {
  const it = IDEAS[family] || IDEAS[family.normalize('NFC')];
  return (it && it[color]) || GENERIC[color];
}
