CHESS ANALYZER - Game Review for chess.com
================================================

INSTALLATION (Chrome, Edge, Brave)
1. Open chrome://extensions
2. Turn on "Developer mode" (top right)
3. Click "Load unpacked"
4. Select this folder (ChessAnalyzer)

HOW TO USE
- Play a game on chess.com (online or against a bot).
- When the game ends, click the "Chess Review" button (navy and gold),
  right below chess.com's "Game Review" button in the game-over window.
- The review opens in a new tab and the analysis starts.
- For an archived game or a PGN: click the extension icon and paste the PGN.

Shortcuts: left/right arrows to step through moves, Home/End, Space for autoplay,
F to flip the board.

After updating the files: chrome://extensions, then the reload button on the
extension's card.

BACKGROUND ANALYSIS
- Against a bot: the analysis runs during the game, so the review is ready at the end.
- Against a human: nothing runs during the game (chess.com fair-play rules).
  The analysis starts automatically as soon as the game is over.

WHAT THE REVIEW SHOWS
- Accuracy for each player
- Every move classified: brilliant, great, best, excellent, good, book,
  inaccuracy, miss, mistake, blunder
- Clickable evaluation graph, evaluation bar, best-move arrow
- Opening name
- Coach comments on every move, with the recommended line
- Key moments, accuracy by game phase, autoplay, sounds
- Three analysis depths (10, 14, 18)

Everything is computed on your computer by Stockfish. No data is sent anywhere.
The classification thresholds are specific to this extension: results may differ
slightly from chess.com's official Game Review.

OPEN-SOURCE COMPONENTS
- Stockfish 19 (stockfish.js, GPLv3): engine/
- chess.js (BSD-2-Clause): lib/
- "cburnett" pieces by Colin M.L. Burnett (GPLv2+): pieces.css
- Opening names: lichess-org/chess-openings (CC0): openings.json
