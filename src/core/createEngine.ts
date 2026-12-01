import { GomokuAiOne } from "./gomokuAiOne"
import { GomokuAiTwo } from "./gomokuAiTwo"
import { MasterEngine, Timing } from "./master"
import { GomokuPvs } from "./pvs/gomokuPvsAi"
import { Board, Engine, Position, Turn } from "../type"

/** The engine of the given name, ready to compute a move */
export function createEngine(
  engine: Engine,
  board: Board,
  turn: Turn,
  moveHistory: Position[],
  verbose: boolean,
  /** the thinking time of the master engine, which ignores `remaining` */
  masterTiming?: Timing,
) {
  switch (engine) {
    case "master":
      return new MasterEngine(board, moveHistory, verbose, masterTiming)
    case "basicOne":
      return new GomokuAiOne(board, turn, moveHistory)
    case "basicTwo":
      return new GomokuAiTwo(board, turn, moveHistory)
    case "defensiveOne":
      return new GomokuAiOne(board, turn, moveHistory, true)
    case "pvsOne":
      return new GomokuPvs(board, turn, {
        basicEngine: new GomokuAiOne(board, turn, moveHistory),
        moveHistory,
        verbose,
        dynamicLimit: (depth: number, moveCount: number) =>
          depth === 0 ? 9 : Math.max(1, 2 + Math.min(moveCount / 2, 4) - depth),
      })
    case "pvsTwo":
      return new GomokuPvs(board, turn, {
        basicEngine: new GomokuAiTwo(board, turn, moveHistory),
        moveHistory,
        verbose,
        dynamicLimit: (depth: number, moveCount: number) => {
          if (depth > 5) {
            return 1
          }
          if (moveCount < 6) {
            return [12, 4, 3, 2, 1, 1][depth]
          }
          return Math.max(1, 6 - depth)
        },
      })
  }
}
