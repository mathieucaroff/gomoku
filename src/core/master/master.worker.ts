// A helper of the parallel search: it searches the root moves it is given,
// keeping its transposition table from one move and depth to the next.

import { Durations, Refutation, Searcher } from "./search"
import { Aborted } from "./threats"

export type HelperRequest =
  | {
      type: "init"
      size: number
      /** the moves of the game, as [x, y] */
      moves: number[][]
      /** when to stop searching, in Date.now() time */
      hard: number
    }
  | {
      type: "search"
      id: number
      move: number
      depth: number
      alpha: number
    }
  | {
      /** whether the opponent finds a win after the move, see refutes() */
      type: "refutes"
      id: number
      move: number
      durations: Durations
      /** moves played first, see refutes() */
      prefix: number[]
    }

export type HelperResponse =
  | { id: number; score: number; nodes: number }
  | { id: number; refutation: Refutation }
  | { id: number; aborted: true }

let searcher: Searcher
let hard = 0

self.onmessage = (event: MessageEvent<HelperRequest>) => {
  let request = event.data
  if (request.type === "init") {
    searcher = new Searcher(request.size, request.moves)
    hard = request.hard
    return
  }
  let response: HelperResponse
  if (request.type === "refutes") {
    let { id, move, durations, prefix } = request
    response = { id, refutation: searcher.refutes(move, durations, prefix) }
    self.postMessage(response)
    return
  }
  let { id, move, depth, alpha } = request
  let moveCount = searcher.board.moveCount
  searcher.deadline = hard
  try {
    let score = searcher.searchRootMove(move, depth, alpha)
    response = { id, score, nodes: searcher.nodes }
  } catch (error) {
    if (!(error instanceof Aborted)) throw error
    while (searcher.board.moveCount > moveCount) searcher.board.undo()
    response = { id, aborted: true }
  }
  self.postMessage(response)
}
