# [Gomoku AI](https://gomokuai.vercel.app/)

Play gomoku against an AI [by clicking this link](https://gomokuai.vercel.app/).

[![Game board](asset/screenshot/game.png)](https://gomoku.ea9c.com/)

## Features

- Six AI engines, from easy to Master, the strongest, which run in Web Workers so the page stays responsive
- Human vs AI, AI vs human, human vs human and AI vs AI games
- Boards from 13x13 to 19x19, or any size from 5x5 to 26x26 through the URL
- A score bar with an evaluation of the position, and the winning line highlighted
- Help while you play: **Hint**, the move of the engine; **Half hint**, the two best moves as Master sees them; **Plausible**, the moves after which Master finds no win when deciding its reply, with its usual thinking time for each move. The moves are checked in parallel on all the cores, with a progress bar; the squares more than 4 squares away from every stone are checked as one. It can take a while: about 17 seconds in a quiet position, on a computer with 16 cores or more, longer with fewer cores. When at least 7 moves are plausible, the weakest 15% of them, after which Master scores its reply best, are verified one move deeper: after the move and that reply, if Master refutes every answer tried (the moves which were plausible, and the squares near the move and the reply), the move is dropped. The results are kept until the page is closed or reloaded, and shown again at once when Plausible is pressed in the same position
- The score bar can be hidden, or shown in a smart mode: not while you play, since it would give a hint, but when replaying, once the game is over, and when two AIs play one another
- Replay of the game, by clicking a move of the history or with the ⏮ ◀ ▶ ⏭ buttons
- Optional move numbers on the stones
- Light, dark or system theme
- The game in progress and the preferences are saved in the browser
- Keyboard shortcuts: <kbd>Ctrl</kbd>+<kbd>Z</kbd> to undo, <kbd>[</kbd> and <kbd>]</kbd> for the previous and next move, the arrow keys to move on the board
- On phones, a first tap shows the stone and a second tap plays it
- Screen reader support: labelled squares and announced moves
- Games can be exported and imported as text, or shared with a link, copied with "Copy game link"
- Installable as an app, and playable offline once visited

## Alternative configurations

- [You play first](https://gomokuai.vercel.app/)
- [The AI plays first](https://gomokuai.vercel.app/?versus=aiHuman)
- [Two AIs play against one another](https://gomokuai.vercel.app/?versus=aiAi)
- [You play first and the AI is too defensive](https://gomokuai.vercel.app/?engine=defensiveOne)
- [Play on a 15x15 board](https://gomokuai.vercel.app/?size=15)
- [Play against the strongest engine](https://gomokuai.vercel.app/?engine=master)

### URL parameters

| Parameter             | Values                                                               | Default                         |
| --------------------- | -------------------------------------------------------------------- | ------------------------------- |
| `versus`              | `humanAi`, `aiHuman`, `humanHuman`, `aiAi`                           | `humanAi`                       |
| `engine`              | `defensiveOne`, `basicOne`, `pvsOne`, `basicTwo`, `pvsTwo`, `master` | `basicOne`                      |
| `secondEngine`        | `same`, or an engine, for the second AI of an AI vs AI game          | `same`                          |
| `size`                | the board size, from 5 to 26                                         | `19`                            |
| `dark`                | `1` for the dark theme, `0` for the light one                        | the system                      |
| `moveNumbers`         | `1` to show the move numbers on the stones                           | `0`                             |
| `scoreBar`            | `always`, `smart` (not while you play) or `hidden`                   | the saved choice, else `always` |
| `game`                | the moves, e.g. `J10_K11+J11`                                        | none                            |
| `maximumThinkingTime` | the time the AI may think, in milliseconds, except Master            | `2000`                          |
| `playerColors`        | the stone colors, as hexadecimal, e.g. `000:fff`                     | `000:fff`                       |
| `highlightColors`     | the colors of the winning line of each player, e.g. `0f0:0f0`        | `0f0:0f0`                       |
| `verbose`             | `1` to log the search of the PVS and Master engines                  | `0`                             |

The URL parameters take precedence over the game and preferences saved in the browser. Invalid values are ignored, with a warning in the console.

## AI algorithms

### Basic AI One

The underlying principles of the Basic AI One are simple:

- Identify all the groups of five aligned positions in the board, be it a vertical, horizontal or diagonal alignment.
- For each color, figure out all the lines of five, four, three, two and one pieces of that color which do not contain the other color
- Play at the place of greatest priority.

The priority of a position is a nine-uplet, i.e. a series of nine numbers. The first is the number of lines of five that would be **completed** by playing there. The second is the number of lines of five that would be **prevented** by playing there. The third is the number of lines of four that would be completed. The fourth is the number of lines of four that would be prevented, and so on till the ninth.

### Basic AI Two

The Basic AI Two addresses an issue with the Basic AI One where it would play to extend a semi-blocked line of two pieces into a line of three pieces, when it should have played to prevent the opponent from getting a pair of three-pieces unblocked alignments. This behaviour is obtained by merging two priority levels for alignments of one or two pieces: the priority for extending our lines is no longer superior to the priority for blocking the opponent.

The Basic AI Two wins more than 80% of the games against the Basic AI One when playing second, and more than 90% of them when playing first. Indeed, Basic AI Two lost one game in a batch of eleven.

### PVS

The PVS algorithm implemented in this game relies on a "Basic AI" as a heuristic, which tells it in what order the moves should be examined. When the depth limit is reached, the heuristic used to measure the value of a position is based on the outcome of the game: "lose", "draw" or "win", as well as the number of moves it took to reach that outcome. If the outcome is a draw, the position scores 0. If the outcome is a win, the position scores `2 ** (412 - (number of half-moves))`.

### Master

The strongest engine, in `src/core/master/`, thinks about 2 seconds a move, and never more than 3.

- **Shapes:** for every empty square, the board keeps what playing there would make for each color along each of its four lines: five, open four, four, open three, three, open two or two. These come from a table of every neighbourhood of four squares on each side, precomputed when the engine loads, and are updated move after move around the last stone only. Combined over the four lines, they give the threat of each square, such as a four with an open three.
- **Forced wins:** a threat-space search first looks for a victory by continuous fours (VCF), where every reply is forced, then by fours and open threes (VCT), trying every defense including the defender's own fours. When the opponent has a VCF, only the moves which stop it are searched.
- **Search:** iterative deepening of a principal variation search, with a transposition table indexed by a Zobrist hash, killer moves, the history heuristic and late move reductions. Only the threatening squares are searched when the opponent has an open three, the blocking square when they have a four, and otherwise the best squares by their shapes for both colors. Forced blocks cost no depth.
- **Evaluation:** the lines of five each color can still complete, weighted by their stones, plus bonuses for double threats.
- **Parallel search:** the root moves are shared among several workers: one per core of the device but one, up to 8. Each iteration searches the best move first, then the others in parallel, each worker knowing the score to beat.

Master wins nearly every game against PVS-two, the strongest of the other engines.

### Score bar

The score bar above the board does not come from the engines: it is a quick static evaluation of the shown position (`src/core/evaluate.ts`). It weighs the lines of five each player can still complete, plus what having the move is worth. A five, or a four that cannot be stopped, is decisive.

## Development

The project uses [Bun](https://bun.sh/) and [Vite](https://vite.dev/).

```sh
bun install
bun run dev        # development server
bun run build      # production build, in dist/
bun run preview    # serve the production build
bun run typecheck  # TypeScript checks
bun run test       # unit tests
bun run test:e2e   # end-to-end tests, in Chrome, Chromium or Edge
bun run check-knip # unused files, dependencies and exports
```

The end-to-end tests build the app, serve it and drive the browser installed on the machine. Set `CHROME_PATH` if it is not found.
