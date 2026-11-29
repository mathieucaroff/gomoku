// Runs the AI engines off the main thread, so that the page stays responsive
// while the AI is thinking, and so that a search can be interrupted by
// terminating the worker.

import { getBoard, getTurn } from "./board"
import { GomokuAiOne } from "./core/gomokuAiOne"
import { GomokuAiTwo } from "./core/gomokuAiTwo"
import { GomokuPvs } from "./core/pvs/gomokuPvsAi"
import { Board, Engine, GetMoveOutput, Position, Turn } from "./type"

export interface AiRequest {
  engine: Engine
  size: number
  moveHistory: Position[]
  maximumThinkingTime: number
  verbose: boolean
}

export type AiResponse = GetMoveOutput

function createEngine(
  engine: Engine,
  board: Board,
  turn: Turn,
  moveHistory: Position[],
  verbose: boolean,
) {
  switch (engine) {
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

self.onmessage = (event: MessageEvent<AiRequest>) => {
  let { engine, size, moveHistory, maximumThinkingTime, verbose } = event.data
  let board = getBoard(moveHistory, size)
  let turn = getTurn(moveHistory)

  let beginning = Date.now()
  // The remaining function returns 1 when 100% of the allocated time is still
  // available, and less than 0 when more than all the allocated time has been
  // used.
  const remaining = () => 1 + (beginning - Date.now()) / maximumThinkingTime

  let { gameover, moveArray, score } = createEngine(
    engine,
    board,
    turn,
    moveHistory,
    verbose,
  ).getMove(remaining, beginning)

  let response: AiResponse = { gameover, moveArray, score }
  self.postMessage(response)
}
