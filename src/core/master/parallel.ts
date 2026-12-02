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
  Refutation,
  insertTop,
  Scored,
  Searcher,
  WIN_BOUND,
} from "./search"

/** At most this many helpers, beyond which root splitting gains little */
const MAX_HELPERS = 8
/** At most this many helpers for the plausible moves, which scale better */
const MAX_CHECKERS = 15

/** The plausible moves are verified when there are at least this many */
const MIN_PLAUSIBLE_TO_VERIFY = 7
/** The share of the plausible moves verified: the weakest ones */
const SUSPECT_SHARE = 0.15

/** Checking every move, then verifying the weakest plausible ones */
export type PlausiblePhase = "checking" | "verifying"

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
  /** What the opponent found after the move, or null if failed */
  async refutes(move: number, durations: Durations, prefix: number[]) {
    let id = this.nextId++
    let response = await this.send(
      { type: "refutes", id, move, durations, prefix },
      // with time for the helper to load
      Date.now() + durations.hard + 2_000,
    )
    return response && "refutation" in response ? response.refutation : null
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
 * Then, when at least 7 moves are plausible, the weakest 15% of them, those
 * after which the reply of Master scores best, are verified one move
 * deeper: once the move and that reply are played, the answers of the
 * player are checked in turn. The first answer which is not refuted keeps
 * the move plausible; if all of them are refuted, it is not. The answers
 * tried are the moves which were plausible, and the squares near the move
 * and the reply.
 *
 * @param onProgress called with the phase, the checks done, and their total
 */
export async function plausibleMoves(
  size: number,
  moveHistory: Position[],
  beginning: number,
  verbose: boolean,
  onProgress: (
    phase: PlausiblePhase,
    done: number,
    total: number,
  ) => void = () => {},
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
  let results = new Map<number, Refutation>()
  let verified = 0
  let dropped = 0
  try {
    await runChecks(
      helpers,
      searcher,
      durations,
      checks.map((move) => ({
        move,
        prefix: [],
        done: (result) => results.set(move, result),
      })),
      (done, total) => onProgress("checking", done, total),
    )

    let plausible = checks.filter((move) => !results.get(move)!.refuted)
    if (plausible.length >= MIN_PLAUSIBLE_TO_VERIFY) {
      let suspects = plausible
        .filter((move) => results.get(move)!.reply >= 0)
        .sort((a, b) => results.get(b)!.score - results.get(a)!.score)
        .slice(0, Math.ceil(plausible.length * SUSPECT_SHARE))
      let survivors = new Set<number>()
      let lists = suspects.map((suspect) => {
        let reply = results.get(suspect)!.reply
        return answersTo(board, suspect, reply, plausible).map(
          (answer): Check => ({
            move: answer,
            prefix: [suspect, reply],
            skip: () => survivors.has(suspect),
            done: (result) => {
              if (!result.refuted) survivors.add(suspect)
            },
          }),
        )
      })
      // in turns, so the moves which are fine are cleared first
      let interleaved: Check[] = []
      let longest = Math.max(0, ...lists.map((list) => list.length))
      for (let k = 0; k < longest; k++) {
        for (let list of lists) if (list[k]) interleaved.push(list[k])
      }
      await runChecks(
        helpers,
        searcher,
        durations,
        interleaved,
        (done, total) => onProgress("verifying", done, total),
      )
      suspects.forEach((suspect, k) => {
        if (lists[k].length > 0 && !survivors.has(suspect)) {
          results.get(suspect)!.refuted = true
          dropped++
        }
      })
      verified = suspects.length
    }
  } finally {
    for (let helper of helpers) helper.terminate()
  }

  let plausible = near.filter((move) => !results.get(move)!.refuted)
  if (far.length > 0 && !results.get(far[0])!.refuted) plausible.push(...far)
  plausible.sort((a, b) => a - b)
  log(
    `${plausible.length} plausible moves of ${near.length + far.length}, ` +
      `${checks.length} checks, ${dropped} of ${verified} verified dropped, ` +
      `${Date.now() - beginning} ms`,
  )
  return { gameover: false, moveArray: plausible.map(positionOf(searcher)) }
}

/** A move to check, after the moves of the prefix */
interface Check {
  move: number
  prefix: number[]
  /** whether the check is not needed any more */
  skip?: () => boolean
  done: (result: Refutation) => void
}

/** Run the checks on the helpers, in order, or here without helpers */
async function runChecks(
  helpers: Helper[],
  searcher: Searcher,
  durations: Durations,
  checks: Check[],
  onProgress: (done: number, total: number) => void,
) {
  let queue = [...checks]
  let unchecked: Check[] = []
  let done = 0
  let running = 0
  let next = () => {
    queue = queue.filter((check) => !check.skip?.())
    return queue.shift()
  }
  let progress = () => {
    queue = queue.filter((check) => !check.skip?.())
    onProgress(done, done + running + queue.length)
  }
  progress()
  await Promise.all(
    helpers.map(async (helper) => {
      for (let check = next(); check; check = next()) {
        running++
        let result = await helper.refutes(check.move, durations, check.prefix)
        running--
        if (result === null) {
          unchecked.push(check)
          return
        }
        done++
        check.done(result)
        progress()
      }
    }),
  )
  // what the helpers could not check, or all of it without helpers
  for (let check of [...unchecked, ...queue]) {
    if (check.skip?.()) continue
    check.done(searcher.refutes(check.move, durations, check.prefix))
    done++
    progress()
  }
}

/**
 * The answers to try after the move and the reply: the moves which were
 * plausible, the squares at most 2 squares from the move or the reply, and
 * those on the lines of the reply, most promising first
 */
function answersTo(
  board: Searcher["board"],
  move: number,
  reply: number,
  plausible: number[],
) {
  let answers = new Set(plausible)
  let size = board.size
  let add = (x: number, y: number) => {
    if (0 <= x && x < size && 0 <= y && y < size) {
      answers.add(board.index(x, y))
    }
  }
  for (let square of [move, reply]) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        add(board.x(square) + dx, board.y(square) + dy)
      }
    }
  }
  for (let [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]) {
    for (let k = -4; k <= 4; k++) {
      add(board.x(reply) + k * dx, board.y(reply) + k * dy)
    }
  }
  let color = board.turn()
  let interest = (square: number) =>
    board.squareScore(square, color) + board.squareScore(square, 3 - color)
  return [...answers]
    .filter(
      (square) =>
        square !== move && square !== reply && board.cells[square] === 0,
    )
    .sort((a, b) => interest(b) - interest(a))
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
