// The master engine, searching with several workers: root splitting.
//
// Each iteration of the iterative deepening first searches the best move of
// the previous iteration in full, which gives the score to beat. The other
// root moves are then shared among the helpers, one at a time, each helper
// getting the best score found so far, so it can prune with it.

import { findWinningLines, getBoard } from "../../board"
import { GetMoveOutput, Position } from "../../type"
import { getLimits, MASTER_TIMING, MasterEngine, Timing } from "."
import type { HelperRequest, HelperResponse } from "./master.worker"
import { INFINITY, Searcher, WIN_BOUND } from "./search"

/** At most this many helpers, beyond which root splitting gains little */
const MAX_HELPERS = 8

/** A worker which searches root moves, see master.worker.ts */
class Helper {
  private worker: Worker
  private nextId = 0
  private pending = new Map<number, (response: HelperResponse | null) => void>()
  failed = false
  /** when to stop waiting for an answer, in Date.now() time */
  private hard: number

  constructor(init: HelperRequest & { type: "init" }) {
    this.hard = init.hard
    this.worker = new Worker(new URL("./master.worker.ts", import.meta.url), {
      type: "module",
    })
    this.worker.onmessage = (event: MessageEvent<HelperResponse>) => {
      let resolve = this.pending.get(event.data.id)
      this.pending.delete(event.data.id)
      resolve?.(event.data)
    }
    this.worker.onerror = (event) => {
      event.preventDefault?.()
      this.failed = true
      for (let resolve of this.pending.values()) resolve(null)
      this.pending.clear()
    }
    this.worker.postMessage(init)
  }

  /** The score of the root move, or null if aborted or failed */
  search(move: number, depth: number, alpha: number) {
    return new Promise<number | null>((resolve) => {
      if (this.failed) return resolve(null)
      let id = this.nextId++
      // a helper still loading would answer late: no waiting past the time
      let timeout = setTimeout(
        () => this.pending.get(id)?.(null),
        this.hard - Date.now() + 20,
      )
      this.pending.set(id, (response) => {
        clearTimeout(timeout)
        this.pending.delete(id)
        resolve(response && "score" in response ? response.score : null)
      })
      let request: HelperRequest = { type: "search", id, move, depth, alpha }
      this.worker.postMessage(request)
    })
  }

  terminate() {
    this.worker.terminate()
    for (let resolve of this.pending.values()) resolve(null)
  }
}

/**
 * The move of the master engine, searched with several workers when the
 * device has the cores for it, in this thread otherwise
 */
export async function searchInParallel(
  size: number,
  moveHistory: Position[],
  beginning: number,
  verbose: boolean,
  timing: Timing = MASTER_TIMING,
): Promise<GetMoveOutput> {
  let board = getBoard(moveHistory, size)
  let helperCount = Math.min(
    MAX_HELPERS,
    (globalThis.navigator?.hardwareConcurrency ?? 1) - 1,
  )
  if (
    findWinningLines(board).length > 0 ||
    helperCount < 2 ||
    typeof Worker === "undefined"
  ) {
    return new MasterEngine(board, moveHistory, verbose, timing).getMove(
      () => 1,
      beginning,
    )
  }
  let log = (text: string) => {
    if (verbose) console.log(`[master] ${text}`)
  }

  let limits = getLimits(beginning, timing)
  let moves = moveHistory.map(({ x, y }) => [x, y])
  // started first, so they load during the search for forced wins
  let helpers: Helper[] = []
  try {
    for (let k = 0; k < helperCount; k++) {
      helpers.push(new Helper({ type: "init", size, moves, hard: limits.hard }))
    }
  } catch {
    // no workers here: searched in this thread below
  }

  let searcher = new Searcher(size, moves, 16)
  let toPosition = (square: number) => ({
    x: searcher.board.x(square),
    y: searcher.board.y(square),
  })
  try {
    let root = searcher.analyzeRoot(limits.threats)
    if (root.decided) {
      log(`${root.reason}, ${Date.now() - beginning} ms`)
      return { gameover: false, moveArray: root.moves.map(toPosition) }
    }
    let move = await splitRoot(helpers, root.moves, limits, log)
    if (move === null) {
      // the helpers failed: search here, in the time left
      log("helpers unavailable, searching in this thread")
      move = searcher.searchRoot(root.moves, limits, log).move
    }
    log(`${Date.now() - beginning} ms`)
    return { gameover: false, moveArray: [toPosition(move)] }
  } finally {
    for (let helper of helpers) helper.terminate()
  }
}

/**
 * Iterative deepening over the root moves, shared among the helpers.
 * Returns the best move, or null if no iteration could complete.
 */
async function splitRoot(
  helpers: Helper[],
  moves: number[],
  limits: { soft: number; hard: number },
  log: (text: string) => void,
): Promise<number | null> {
  if (helpers.length === 0) return null
  let bestMove: number | null = null
  let scores = new Map<number, number>()
  // which helper searched each move last, as its table knows that move best
  let lastHelper = new Map<number, Helper>()

  for (let depth = 1; depth < 64; depth++) {
    let alpha = -INFINITY
    let iterationBest: number | null = null
    let aborted = false

    // the best move so far, in full
    let first = await helpers[0].search(moves[0], depth, -INFINITY)
    lastHelper.set(moves[0], helpers[0])
    if (first === null) {
      aborted = true
    } else {
      alpha = first
      iterationBest = moves[0]
      scores.set(moves[0], first)

      // the others, with the score to beat
      let queue = moves.slice(1)
      let take = (helper: Helper) => {
        let k = queue
          .slice(0, helpers.length)
          .findIndex((move) => lastHelper.get(move) === helper)
        return queue.splice(Math.max(k, 0), 1)[0]
      }
      await Promise.all(
        helpers.map(async (helper) => {
          while (queue.length > 0 && !aborted) {
            let move = take(helper)
            lastHelper.set(move, helper)
            let score = await helper.search(move, depth, alpha)
            if (score === null) {
              aborted = true
              return
            }
            scores.set(move, score)
            if (score > alpha) {
              alpha = score
              iterationBest = move
            }
          }
        }),
      )
    }

    if (aborted) {
      // the first move, searched in full, or a better one, is reliable
      if (iterationBest !== null) bestMove = iterationBest
      log(`depth ${depth} interrupted`)
      break
    }
    bestMove = iterationBest
    moves = [...moves].sort(
      (a, b) => (scores.get(b) ?? -INFINITY) - (scores.get(a) ?? -INFINITY),
    )
    log(`depth ${depth}: score ${alpha}`)
    if (Math.abs(alpha) > WIN_BOUND || Date.now() > limits.soft) break
  }
  return bestMove
}
