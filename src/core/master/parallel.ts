// The master engine, searching with several workers.
//
// The move, and the two best moves of the half hint: root splitting. Each
// iteration of the iterative deepening first searches the best move of the
// previous iteration in full, which gives the score to beat. The other root
// moves are then shared among the helpers, one at a time, each helper
// getting the score to beat so far, so it can prune with it.
//
// The plausible moves: every move is checked on its own, so the checks are
// shared among the helpers.

import { findWinningLines, getBoard } from "../../board"
import { GetMoveOutput, Position } from "../../type"
import { getLimits, MASTER_TIMING, MasterEngine, Timing } from "."
import type { HelperRequest, HelperResponse } from "./master.worker"
import {
  Durations,
  INFINITY,
  insertTop,
  Scored,
  Searcher,
  WIN_BOUND,
} from "./search"

/** At most this many helpers, beyond which root splitting gains little */
const MAX_HELPERS = 8
/** At most this many helpers for the plausible moves, which scale better */
const MAX_CHECKERS = 15

/** A worker which searches root moves, see master.worker.ts */
class Helper {
  private worker: Worker
  private nextId = 0
  private pending = new Map<number, (response: HelperResponse | null) => void>()
  failed = false
  /** when to stop waiting for a search, in Date.now() time */
  private hard: number

  constructor(init: HelperRequest & { type: "init" }) {
    this.hard = init.hard
    this.worker = new Worker(new URL("./master.worker.ts", import.meta.url), {
      type: "module",
    })
    this.worker.onmessage = (event: MessageEvent<HelperResponse>) => {
      this.pending.get(event.data.id)?.(event.data)
    }
    this.worker.onerror = (event) => {
      event.preventDefault?.()
      this.failed = true
      for (let resolve of [...this.pending.values()]) resolve(null)
    }
    this.worker.postMessage(init)
  }

  /** Send the request, and get its response, or null past `waitUntil` */
  private send(request: HelperRequest, waitUntil: number) {
    return new Promise<HelperResponse | null>((resolve) => {
      if (this.failed || request.type === "init") return resolve(null)
      let id = request.id
      // a helper still loading would answer late: no waiting past the time
      let timeout = setTimeout(
        () => this.pending.get(id)?.(null),
        waitUntil - Date.now(),
      )
      this.pending.set(id, (response) => {
        clearTimeout(timeout)
        this.pending.delete(id)
        resolve(response)
      })
      this.worker.postMessage(request)
    })
  }

  /** The score of the root move, or null if aborted or failed */
  async search(move: number, depth: number, alpha: number) {
    let id = this.nextId++
    let response = await this.send(
      { type: "search", id, move, depth, alpha },
      this.hard + 20,
    )
    return response && "score" in response ? response.score : null
  }

  /** Whether the opponent finds a win after the move, or null if failed */
  async refutes(move: number, durations: Durations) {
    let id = this.nextId++
    let response = await this.send(
      { type: "refutes", id, move, durations },
      // with time for the helper to load
      Date.now() + durations.hard + 2_000,
    )
    return response && "refuted" in response ? response.refuted : null
  }

  terminate() {
    this.worker.terminate()
    for (let resolve of [...this.pending.values()]) resolve(null)
  }
}

/**
 * Start the helpers, as many as the cores of the device but one, up to the
 * maximum. None when there would be fewer than two, or no workers here.
 */
function startHelpers(
  maximum: number,
  size: number,
  moves: number[][],
  hard: number,
) {
  let count = Math.min(
    maximum,
    (globalThis.navigator?.hardwareConcurrency ?? 1) - 1,
  )
  let helpers: Helper[] = []
  if (count < 2 || typeof Worker === "undefined") return helpers
  try {
    for (let k = 0; k < count; k++) {
      helpers.push(new Helper({ type: "init", size, moves, hard }))
    }
  } catch {
    // no workers here: the caller searches in its own thread
  }
  return helpers
}

/** What the tasks below share: the position, and the logs */
function prepare(size: number, moveHistory: Position[], verbose: boolean) {
  let board = getBoard(moveHistory, size)
  return {
    board,
    gameover: findWinningLines(board).length > 0,
    moves: moveHistory.map(({ x, y }) => [x, y]),
    log: (text: string) => {
      if (verbose) console.log(`[master] ${text}`)
    },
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
  let { board, gameover, moves, log } = prepare(size, moveHistory, verbose)
  let limits = getLimits(beginning, timing)
  // started first, so they load during the search for forced wins
  let helpers = gameover
    ? []
    : startHelpers(MAX_HELPERS, size, moves, limits.hard)
  if (gameover || helpers.length === 0) {
    return new MasterEngine(board, moveHistory, verbose, timing).getMove(
      () => 1,
      beginning,
    )
  }

  let searcher = new Searcher(size, moves, 16)
  let toPosition = positionOf(searcher)
  try {
    let root = searcher.analyzeRoot(limits.threats)
    if (root.decided) {
      log(`${root.reason}, ${Date.now() - beginning} ms`)
      return { gameover: false, moveArray: root.moves.map(toPosition) }
    }
    let best = await splitRoot(helpers, root.moves, limits, log, 1)
    if (best === null) {
      // the helpers failed: search here, in the time left
      log("helpers unavailable, searching in this thread")
      best = searcher.searchRoot(root.moves, limits, log).moves
    }
    log(`${Date.now() - beginning} ms`)
    return { gameover: false, moveArray: [toPosition(best[0])] }
  } finally {
    for (let helper of helpers) helper.terminate()
  }
}

/**
 * The two best moves as Master sees them, best first. Master's own move is
 * always one of them.
 */
export async function halfHint(
  size: number,
  moveHistory: Position[],
  beginning: number,
  verbose: boolean,
  timing: Timing = MASTER_TIMING,
): Promise<GetMoveOutput> {
  let { gameover, moves, log } = prepare(size, moveHistory, verbose)
  if (gameover) return { gameover, moveArray: [] }
  let limits = getLimits(beginning, timing)
  let helpers = startHelpers(MAX_HELPERS, size, moves, limits.hard)
  let searcher = new Searcher(size, moves, 16)
  let board = searcher.board
  let toPosition = positionOf(searcher)
  let answer = (squares: number[]) => ({
    gameover: false,
    moveArray: squares.slice(0, 2).map(toPosition),
  })
  try {
    if (board.moveCount === 0) {
      // the center, and next to it
      let center = Math.floor(size / 2)
      return answer([
        board.index(center, center),
        board.index(center + 1, center + 1),
      ])
    }
    let root = searcher.analyzeRoot(limits.threats)
    if (root.decided && root.moves.length >= 2) return answer(root.moves)
    let candidates = [...new Set([...root.moves, ...searcher.rootCandidates()])]
    if (candidates.length <= 2) return answer(candidates)
    let best =
      (await splitRoot(helpers, candidates, limits, log, 2)) ??
      searcher.searchRoot(candidates, limits, log, 2).moves
    if (root.decided) {
      // the move Master would play, known without searching, comes first
      best = [root.moves[0], ...best.filter((move) => move !== root.moves[0])]
    }
    log(`half hint, ${Date.now() - beginning} ms`)
    return answer(best)
  } finally {
    for (let helper of helpers) helper.terminate()
  }
}

/**
 * The moves after which Master, playing the opponent, does not find a win
 * when deciding its reply, with its usual time limits. The squares farther
 * than 4 squares from every stone change no line, so one of them is checked
 * for all.
 *
 * @param onProgress called with the number of moves checked, and to check
 */
export async function plausibleMoves(
  size: number,
  moveHistory: Position[],
  beginning: number,
  verbose: boolean,
  onProgress: (done: number, total: number) => void = () => {},
  timing: Timing = MASTER_TIMING,
): Promise<GetMoveOutput> {
  let { gameover, moves, log } = prepare(size, moveHistory, verbose)
  if (gameover) return { gameover, moveArray: [] }
  let searcher = new Searcher(size, moves, 16)
  let board = searcher.board
  let near: number[] = []
  let far: number[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board.cells[board.index(x, y)] !== 0) continue
      let isNear = moveHistory.some(
        (stone) => Math.max(Math.abs(stone.x - x), Math.abs(stone.y - y)) <= 4,
      )
      ;(isNear ? near : far).push(board.index(x, y))
    }
  }
  let checks = far.length > 0 ? [...near, far[0]] : near
  if (moveHistory.length === 0) checks = []

  // the limits of a move of Master, from the start of each check
  let durations: Durations = getLimits(0, timing)
  let helpers = startHelpers(MAX_CHECKERS, size, moves, Infinity)
  let refuted = new Map<number, boolean>()
  let progress = () => onProgress(refuted.size, checks.length)
  progress()
  let queue = [...checks]
  let unchecked: number[] = []
  try {
    await Promise.all(
      helpers.map(async (helper) => {
        while (queue.length > 0) {
          let move = queue.shift()!
          let result = await helper.refutes(move, durations)
          if (result === null) {
            unchecked.push(move)
            return
          }
          refuted.set(move, result)
          progress()
        }
      }),
    )
  } finally {
    for (let helper of helpers) helper.terminate()
  }
  // what the helpers could not check, or all of it without helpers
  for (let move of [...unchecked, ...queue]) {
    refuted.set(move, searcher.refutes(move, durations))
    progress()
  }

  let plausible = near.filter((move) => !refuted.get(move))
  if (far.length > 0 && !refuted.get(far[0])) plausible.push(...far)
  plausible.sort((a, b) => a - b)
  log(
    `${plausible.length} plausible moves of ${near.length + far.length}, ` +
      `${checks.length} checks, ` +
      `${Date.now() - beginning} ms`,
  )
  return { gameover: false, moveArray: plausible.map(positionOf(searcher)) }
}

function positionOf(searcher: Searcher) {
  return (square: number): Position => ({
    x: searcher.board.x(square),
    y: searcher.board.y(square),
  })
}

/**
 * Iterative deepening over the root moves, shared among the helpers.
 * Returns the `count` best moves, best first, or null if no iteration could
 * complete.
 */
async function splitRoot(
  helpers: Helper[],
  moves: number[],
  limits: { soft: number; hard: number },
  log: (text: string) => void,
  count: number,
): Promise<number[] | null> {
  if (helpers.length === 0) return null
  let best: number[] | null = null
  let scores = new Map<number, number>()
  // which helper searched each move last, as its table knows that move best
  let lastHelper = new Map<number, Helper>()

  for (let depth = 1; depth < 64; depth++) {
    let top: Scored[] = []
    let bound = () => (top.length < count ? -INFINITY : top[count - 1].score)
    let aborted = false

    // the best move so far, in full
    let first = await helpers[0].search(moves[0], depth, -INFINITY)
    lastHelper.set(moves[0], helpers[0])
    if (first === null) {
      aborted = true
    } else {
      top.push({ move: moves[0], score: first })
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
            let alpha = bound()
            let score = await helper.search(move, depth, alpha)
            if (score === null) {
              aborted = true
              return
            }
            scores.set(move, score)
            // exact when above the score to beat it was given
            if (score > alpha) insertTop(top, { move, score }, count)
          }
        }),
      )
    }

    if (aborted) {
      // the first moves, searched in full, or better ones, are reliable
      if (top.length >= Math.min(count, moves.length)) {
        best = top.map(({ move }) => move)
      }
      log(`depth ${depth} interrupted`)
      break
    }
    best = top.map(({ move }) => move)
    moves = [...moves].sort(
      (a, b) => (scores.get(b) ?? -INFINITY) - (scores.get(a) ?? -INFINITY),
    )
    log(`depth ${depth}: score ${top[0].score}`)
    if (Math.abs(top[0].score) > WIN_BOUND || Date.now() > limits.soft) break
  }
  return best
}
