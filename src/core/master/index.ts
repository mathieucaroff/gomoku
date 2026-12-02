import { findWinningLines } from "../../board"
import { Board, GetMoveOutput, GomokuEngine, Position } from "../../type"
import { Searcher } from "./search"

/** The thinking time, in milliseconds */
export interface Timing {
  /** what a move usually takes */
  target: number
  /** never more than this, from the request */
  hard: number
}

export const MASTER_TIMING: Timing = { target: 2_000, hard: 2_600 }

/** The deadlines of a search started at `beginning`, in Date.now() time */
export function getLimits(beginning: number, timing: Timing) {
  return {
    // the search for forced wins
    threats: beginning + timing.target * 0.25,
    // no deeper iteration after this
    soft: beginning + timing.target * 0.6,
    hard: beginning + timing.hard,
  }
}

/**
 * The strongest engine: threat-space search for forced wins, then a
 * principal variation search. This class searches in the current thread;
 * the AI worker spreads the search over several threads with parallel.ts.
 */
export class MasterEngine implements GomokuEngine {
  constructor(
    private board: Board,
    private moveHistory: Position[],
    private verbose: boolean,
    private timing = MASTER_TIMING,
  ) {}

  getMove(_remaining: () => number, beginning: number): GetMoveOutput {
    if (findWinningLines(this.board).length > 0) {
      return { gameover: true, moveArray: [] }
    }
    let limits = getLimits(beginning, this.timing)
    let searcher = new Searcher(
      this.board.length,
      this.moveHistory.map(({ x, y }) => [x, y]),
    )
    let board = searcher.board
    let toPosition = (square: number) => ({
      x: board.x(square),
      y: board.y(square),
    })
    let root = searcher.analyzeRoot(limits.threats)
    if (root.decided) {
      this.log(`${root.reason}, ${Date.now() - beginning} ms`)
      return { gameover: false, moveArray: root.moves.map(toPosition) }
    }
    let [move] = searcher.searchRoot(root.moves, limits, (text) =>
      this.log(text),
    ).moves
    this.log(`${searcher.nodes} nodes, ${Date.now() - beginning} ms`)
    return { gameover: false, moveArray: [toPosition(move)] }
  }

  private log(text: string) {
    if (this.verbose) console.log(`[master] ${text}`)
  }
}
