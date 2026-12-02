# Chess-Analysis-Extension

<!-- badges:begin -->
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Top language](https://img.shields.io/github/languages/top/TheShadowNinjaGMD/Chess-Analysis-Extension)
[![Stars](https://img.shields.io/github/stars/TheShadowNinjaGMD/Chess-Analysis-Extension?style=flat)](https://github.com/TheShadowNinjaGMD/Chess-Analysis-Extension/stargazers)
<!-- badges:end -->

> Chromium extension that adds a free Stockfish "Chess Review" button to chess.com's game-over window, plus a progress coach and mistake trainer.

<!-- features:begin -->
## Key Features

- **Chess Review button**: Adds a button to chess.com's game-over screen that opens a full review in a new tab.
- **Runs Stockfish locally**: Analysis runs in your browser with a WebAssembly Stockfish build, not on a server.
- **Quick reviews**: Positions are pre-analysed in the background after a game (and during bot games) so the review opens fast.
- **Win-percentage evaluation**: Shows evaluations as win chances, with mate scores and terminal positions handled.
- **Move quality labels**: Labels such as brilliant, great, best, miss, inaccuracy, mistake and blunder.
- **Uses your chess.com board**: The review shows your own board and piece set.
- **Ask Gambit**: Per-move prompts: show the threat, what should I play, play the best line; explore variations with Stockfish replies.
- **Gambit the mascot**: A knight with seven moods that reacts to your moves and training results.
- **Progress coach**: Finds repeated mistake patterns (11 types, e.g. hanging pieces, missed wins, endgames) and builds a plan; filter by bullet, blitz, rapid or daily.
- **Mistake trainer**: Replays your own mistakes with spaced repetition (1, 3, 7, 16 and 35 day boxes) and a daily streak; up to 12 positions a day.
- **Toolbar popup**: Shows level, streak, games reviewed and a Train now button; the icon badge counts positions due.
- **Game import and openings**: Import games from chess.com and see key ideas per opening.
- **Translations**: Ships with 10 language folders: de, en, es, fr, it, pl, pt_BR, ru, tr, uk.

### Requirements

Any Chromium-based browser (Chrome, Edge, Brave...). Install via **Load unpacked** (steps below). It works on chess.com and relies on that site's page layout and an undocumented endpoint, so a chess.com change can break it.
<!-- features:end -->

## Tech Stack

- HTML, CSS, JavaScript
- Browser extension (Manifest)

## Installation

1. ```bash
   git clone https://github.com/TheShadowNinjaGMD/Chess-Analysis-Extension.git
   cd Chess-Analysis-Extension
   ```
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select this folder.

## Contributing

Issues and pull requests are welcome. For larger changes, please open an issue first to discuss what you would like to change.

<!-- credits:begin -->
## Credits

Uses [Stockfish](https://stockfishchess.org/) (GPL-3.0) for analysis and chess.js for move logic; their license files ship in the `engine/` and `lib/` folders. This is an independent project, not affiliated with or endorsed by Chess.com.
<!-- credits:end -->

<!-- license:begin -->
## License

Released under the [MIT License](LICENSE).
<!-- license:end -->

<!-- more-projects:begin -->
## Check Out My Other Projects

| Project | Type |
|---|---|
| [SwiftNote](https://github.com/TheShadowNinjaGMD/SwiftNote) | macOS app |
| [Timely.app](https://github.com/TheShadowNinjaGMD/Timely.app) | Web app |
| [cobra-chess](https://github.com/TheShadowNinjaGMD/cobra-chess) | Chess tool |
| [Focus-Shade](https://github.com/TheShadowNinjaGMD/Focus-Shade) | macOS app |
| [remindersmenubar](https://github.com/TheShadowNinjaGMD/remindersmenubar) | macOS app |
| [All projects](https://theshadowninjagmd.github.io/) | Portfolio |
<!-- more-projects:end -->
