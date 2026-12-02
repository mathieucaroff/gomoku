// Runs the AI engines off the main thread, so that the page stays responsive
// while the AI is thinking, and so that a search can be interrupted by
// terminating the worker.

import { getBoard, getTurn } from "./board"
import { createEngine } from "./core/createEngine"
import {
  halfHint,
  PlausiblePhase,
  plausibleMoves,
  searchInParallel,
} from "./core/master/parallel"
import { Engine, GetMoveOutput, Position } from "./type"

export interface AiRequest {
  engine: Engine
  size: number
  moveHistory: Position[]
  maximumThinkingTime: number
  verbose: boolean
  /**
   * When the move was asked for, in Date.now() time, so the thinking time
   * of the master engine includes starting the worker
   */
  requestedAt: number
  /**
   * The move, by default; the two best moves of Master; or the moves after
   * which Master does not find a win. The last two ignore `engine`.
   */
  task?: "move" | "halfHint" | "plausible"
}

export type AiResponse = GetMoveOutput

/** Sent while checking the plausible moves, before the response */
export interface AiProgress {
  progress: { phase: PlausiblePhase; done: number; total: number }
}

self.onmessage = async (event: MessageEvent<AiRequest>) => {
  let {
    engine,
    size,
    moveHistory,
    maximumThinkingTime,
    verbose,
    requestedAt,
    task = "move",
  } = event.data

  if (task === "halfHint") {
    let response: AiResponse = await halfHint(
      size,
      moveHistory,
      requestedAt,
      verbose,
    )
    self.postMessage(response)
    return
  }
  if (task === "plausible") {
    let response: AiResponse = await plausibleMoves(
      size,
      moveHistory,
      requestedAt,
      verbose,
      (phase, done, total) => {
        let progress: AiProgress = { progress: { phase, done, total } }
        self.postMessage(progress)
      },
    )
    self.postMessage(response)
    return
  }

  if (engine === "master") {
    // its own thinking time, spread over several workers
    let response: AiResponse = await searchInParallel(
      size,
      moveHistory,
      requestedAt,
      verbose,
    )
    self.postMessage(response)
    return
  }

  let board = getBoard(moveHistory, size)
  let turn = getTurn(moveHistory)

  let beginning = Date.now()
  // The remaining function returns 1 when 100% of the allocated time is still
  // available, and less than 0 when more than all the allocated time has been
  // used.
  const remaining = () => 1 + (beginning - Date.now()) / maximumThinkingTime

  let { gameover, moveArray } = createEngine(
    engine,
    board,
    turn,
    moveHistory,
    verbose,
  ).getMove(remaining, beginning)

  let response: AiResponse = { gameover, moveArray }
  self.postMessage(response)
}
