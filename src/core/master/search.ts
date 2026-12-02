import { MasterBoard } from "./board"
import { Threat } from "./patterns"
import { Aborted, ThreatSearch } from "./threats"

/** The score of a win at the root; a win in n moves scores WIN - n */
const WIN = 1_000_000
export const WIN_BOUND = WIN - 1_000
export const INFINITY = WIN + 1
const MAX_PLY = 96

// transposition table entry flags
const EXACT = 1
const LOWER = 2
const UPPER = 3

/** What having the move is worth */
const TEMPO = 30

/** Time limits, in milliseconds from the start of a search */
export interface Durations {
  /** the search for forced wins */
  threats: number
  /** no deeper iteration after this */
  soft: number
  /** the search stops */
  hard: number
}

export interface Limits {
  /** stop the search, in Date.now() milliseconds */
  hard: number
  /** do not start a deeper iteration after this time */
  soft: number
}

export interface RootResult {
  /** the moves to choose from, best first; empty if the board is full */
  moves: number[]
  /** set when the moves are known without searching, such as a forced win */
  decided: boolean
  /** a description of the decision, for the verbose logs */
  reason: string
}

/**
 * The main search: iterative deepening of a principal variation search,
 * with a transposition table, threat-based move generation, killer moves,
 * the history heuristic and late move reductions.
 */
export class Searcher {
  readonly board: MasterBoard
  readonly threats: ThreatSearch
  nodes = 0
  deadline = Infinity
  private ttMask: number
  private ttLo: Int32Array
  private ttHi: Int32Array
  private ttScore: Int32Array
  private ttDepth: Int8Array
  private ttFlag: Int8Array
  private ttMove: Int16Array
  private killers: Int16Array
  private history: Int32Array
  private moveBuffers: Int16Array[] = []
  private scoreBuffer: Int32Array
  private marks: Int32Array
  private stamp = 0

  constructor(size: number, moveHistory: number[][], ttBits = 19) {
    let board = new MasterBoard(size)
    for (let [x, y] of moveHistory) {
      board.play(board.index(x, y), board.turn())
    }
    this.board = board
    this.threats = new ThreatSearch(board)
    let ttSize = 1 << ttBits
    this.ttMask = ttSize - 1
    this.ttLo = new Int32Array(ttSize)
    this.ttHi = new Int32Array(ttSize)
    this.ttScore = new Int32Array(ttSize)
    this.ttDepth = new Int8Array(ttSize)
    this.ttFlag = new Int8Array(ttSize)
    this.ttMove = new Int16Array(ttSize).fill(-1)
    let area = board.cells.length
    this.killers = new Int16Array(MAX_PLY * 2).fill(-1)
    this.history = new Int32Array(area * 2)
    for (let k = 0; k < MAX_PLY; k++) {
      this.moveBuffers.push(new Int16Array(area))
    }
    this.scoreBuffer = new Int32Array(area)
    this.marks = new Int32Array(area)
  }

  private tick() {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) {
      throw new Aborted()
    }
  }

  /** Run a search that may be aborted, putting the board back if it is */
  private guarded<T>(deadline: number, search: () => T, fallback: T): T {
    let moveCount = this.board.moveCount
    this.deadline = deadline
    this.threats.deadline = deadline
    try {
      return search()
    } catch (error) {
      if (!(error instanceof Aborted)) throw error
      while (this.board.moveCount > moveCount) this.board.undo()
      return fallback
    }
  }

  /** The static evaluation, for the color to move */
  evaluate() {
    let board = this.board
    let color = board.turn()
    let other = 3 - color
    let score = (color === 1 ? board.windowScore : -board.windowScore) + TEMPO
    let own = board.maxThreat(color)
    let theirs = board.maxThreat(other)
    // the opponent has no five, and we cannot make an open four, or the
    // search would have seen it
    if (theirs < Threat.FOUR) {
      if (own >= Threat.FOUR_THREE) score += 6_000
      else if (own === Threat.THREE_THREE) score += 2_500
    }
    if (theirs >= Threat.WIN_NEXT) {
      // an open three of the opponent, to answer now
      score -= 150
    } else if (theirs >= Threat.FOUR_THREE && own < Threat.FOUR) {
      score -= 600
    }
    return score
  }

  /**
   * Write the moves to search, best first, in the move buffer of the ply,
   * and return their number
   */
  private generate(ply: number, ttMove: number, width: number) {
    let board = this.board
    let color = board.turn()
    let other = 3 - color
    let moves = this.moveBuffers[ply]
    let n = 0
    let limited = true
    if (board.maxThreat(other) >= Threat.WIN_NEXT) {
      // an open three of the opponent: block it, or make a four
      let stamp = ++this.stamp
      let squares = this.moveBuffers[ply + 1]
      for (let c of [other, color]) {
        let count = board.squaresWithThreat(c, Threat.FOUR, squares)
        for (let k = 0; k < count; k++) {
          if (this.marks[squares[k]] !== stamp) {
            this.marks[squares[k]] = stamp
            moves[n++] = squares[k]
          }
        }
      }
      limited = false
    } else {
      n = board.candidates(moves)
    }

    let scores = this.scoreBuffer
    let killer1 = this.killers[ply * 2]
    let killer2 = this.killers[ply * 2 + 1]
    for (let k = 0; k < n; k++) {
      let m = moves[k]
      let score =
        board.squareScore(m, color) +
        board.squareScore(m, other) +
        (this.history[m * 2 + color - 1] >> 6)
      if (m === ttMove) score += 1 << 28
      else if (m === killer1 || m === killer2) score += 3_000
      scores[m] = score
    }
    // selection sort of the best `width` moves
    let count = limited ? Math.min(n, width) : n
    for (let i = 0; i < count; i++) {
      let best = i
      for (let j = i + 1; j < n; j++) {
        if (scores[moves[j]] > scores[moves[best]]) best = j
      }
      let swap = moves[i]
      moves[i] = moves[best]
      moves[best] = swap
    }
    return count
  }

  /** The number of moves searched at a ply */
  private width(ply: number) {
    return ply <= 2 ? 16 : ply <= 4 ? 12 : 9
  }

  negamax(depth: number, alpha: number, beta: number, ply: number): number {
    this.tick()
    let board = this.board
    let color = board.turn()
    let other = 3 - color
    if (board.count(color, Threat.FIVE) > 0) return WIN - ply - 1
    let theirFives = board.count(other, Threat.FIVE)
    if (theirFives >= 2) return -(WIN - ply - 2)
    if (theirFives === 0 && board.maxThreat(color) >= Threat.WIN_NEXT) {
      return WIN - ply - 3
    }
    if (ply >= MAX_PLY - 2) return this.evaluate()
    if (theirFives === 1) {
      // a forced block, which costs no depth
      let block = board.findFive(other)
      board.play(block, color)
      let score = -this.negamax(depth, -beta, -alpha, ply + 1)
      board.undo()
      return score
    }
    if (depth <= 0) return this.evaluate()

    // transposition table
    let slot = board.hashLo & this.ttMask
    let ttMove = -1
    if (this.ttLo[slot] === board.hashLo && this.ttHi[slot] === board.hashHi) {
      ttMove = this.ttMove[slot]
      if (this.ttDepth[slot] >= depth) {
        let score = this.fromTable(this.ttScore[slot], ply)
        let flag = this.ttFlag[slot]
        if (
          flag === EXACT ||
          (flag === LOWER && score >= beta) ||
          (flag === UPPER && score <= alpha)
        ) {
          return score
        }
      }
    }

    let n = this.generate(ply, ttMove, this.width(ply))
    if (n === 0) return 0
    let moves = this.moveBuffers[ply]
    let originalAlpha = alpha
    let best = -INFINITY
    let bestMove = moves[0]
    for (let i = 0; i < n; i++) {
      let move = moves[i]
      let quiet =
        board.threatAt(move, color) < Threat.OPEN_THREE &&
        board.threatAt(move, other) < Threat.OPEN_THREE
      board.play(move, color)
      let score: number
      if (i === 0) {
        score = -this.negamax(depth - 1, -beta, -alpha, ply + 1)
      } else {
        let reduction = quiet && depth >= 3 && i >= 3 ? (i >= 8 ? 2 : 1) : 0
        score = -this.negamax(
          depth - 1 - reduction,
          -alpha - 1,
          -alpha,
          ply + 1,
        )
        if (score > alpha && reduction > 0) {
          score = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1)
        }
        if (score > alpha && score < beta) {
          score = -this.negamax(depth - 1, -beta, -alpha, ply + 1)
        }
      }
      board.undo()
      if (score > best) {
        best = score
        bestMove = move
        if (score > alpha) {
          alpha = score
          if (alpha >= beta) {
            if (quiet && this.killers[ply * 2] !== move) {
              this.killers[ply * 2 + 1] = this.killers[ply * 2]
              this.killers[ply * 2] = move
            }
            this.history[move * 2 + color - 1] += depth * depth
            break
          }
        }
      }
    }

    this.ttLo[slot] = board.hashLo
    this.ttHi[slot] = board.hashHi
    this.ttDepth[slot] = depth
    this.ttScore[slot] = this.toTable(best, ply)
    this.ttMove[slot] = bestMove
    this.ttFlag[slot] =
      best <= originalAlpha ? UPPER : best >= beta ? LOWER : EXACT
    return best
  }

  // Win scores count the moves from the root: in the table, from the node
  private toTable(score: number, ply: number) {
    if (score > WIN_BOUND) return score + ply
    if (score < -WIN_BOUND) return score - ply
    return score
  }

  private fromTable(score: number, ply: number) {
    if (score > WIN_BOUND) return score - ply
    if (score < -WIN_BOUND) return score + ply
    return score
  }

  /**
   * The score of a root move, for the color to move, searched at the given
   * depth, exactly if it is above alpha, or as at most alpha otherwise
   */
  searchRootMove(move: number, depth: number, alpha: number) {
    let board = this.board
    board.play(move, board.turn())
    let score: number
    if (alpha <= -INFINITY) {
      score = -this.negamax(depth - 1, -INFINITY, INFINITY, 1)
    } else {
      score = -this.negamax(depth - 1, -alpha - 1, -alpha, 1)
      if (score > alpha) {
        score = -this.negamax(depth - 1, -INFINITY, -alpha, 1)
      }
    }
    board.undo()
    return score
  }

  /**
   * The moves to consider at the root, or the move to play when it is known
   * without searching: a five, a block, an open four, a forced win.
   *
   * @param threatDeadline until when to look for forced wins
   */
  analyzeRoot(threatDeadline: number): RootResult {
    let board = this.board
    let color = board.turn()
    let other = 3 - color
    let buffer = new Int16Array(board.cells.length)
    let list = (threat: number, c: number) =>
      Array.from(buffer.subarray(0, board.squaresWithThreat(c, threat, buffer)))

    if (board.moveCount === 0) {
      let center = Math.floor(board.size / 2)
      return {
        moves: [board.index(center, center)],
        decided: true,
        reason: "opening",
      }
    }
    if (board.count(color, Threat.FIVE) > 0) {
      return { moves: list(Threat.FIVE, color), decided: true, reason: "five" }
    }
    if (board.count(other, Threat.FIVE) > 0) {
      return {
        moves: list(Threat.FIVE, other).slice(0, 1),
        decided: true,
        reason: "block",
      }
    }
    if (board.maxThreat(color) >= Threat.WIN_NEXT) {
      return {
        moves: list(Threat.WIN_NEXT, color),
        decided: true,
        reason: "open four",
      }
    }
    let vcf = this.guarded(
      threatDeadline,
      () => this.threats.vcf(color, 40),
      -1,
    )
    if (vcf >= 0) return { moves: [vcf], decided: true, reason: "VCF" }
    let vct = this.guarded(threatDeadline, () => this.threats.vct(color, 6), -1)
    if (vct >= 0) return { moves: [vct], decided: true, reason: "VCT" }

    let n = this.generate(0, -1, 24)
    let moves = Array.from(this.moveBuffers[0].subarray(0, n))
    if (moves.length === 0) {
      return { moves: [], decided: true, reason: "full board" }
    }
    // against a forced win of the opponent, keep the moves which stop it
    let theirVcf = this.guarded(
      threatDeadline,
      () => this.threats.vcf(other, 40),
      -1,
    )
    if (theirVcf >= 0) {
      let stopping = moves.filter((move) => {
        board.play(move, color)
        let stopped =
          this.guarded(threatDeadline, () => this.threats.vcf(other, 40), -1) <
          0
        board.undo()
        return stopped
      })
      if (stopping.length > 0) moves = stopping
    }
    return {
      moves,
      decided: moves.length === 1,
      reason: moves.length === 1 ? "only move" : "",
    }
  }

  /** The moves worth searching at the root, best first by their shapes */
  rootCandidates() {
    let n = this.generate(0, -1, 24)
    return Array.from(this.moveBuffers[0].subarray(0, n))
  }

  /**
   * Iterative deepening over the root moves, in this thread. Returns the
   * `count` best moves found, best first, and the score of the best.
   */
  searchRoot(
    moves: number[],
    limits: Limits,
    log?: (text: string) => void,
    count = 1,
  ) {
    let best: Scored[] = moves
      .slice(0, count)
      .map((move) => ({ move, score: -INFINITY }))
    let scores = new Map<number, number>()
    this.deadline = limits.hard
    let moveCount = this.board.moveCount
    for (let depth = 1; depth < MAX_PLY - 4; depth++) {
      let top: Scored[] = []
      try {
        for (let move of moves) {
          let bound = top.length < count ? -INFINITY : top[count - 1].score
          let score = this.searchRootMove(move, depth, bound)
          scores.set(move, score)
          if (score > bound) insertTop(top, { move, score }, count)
        }
      } catch (error) {
        if (!(error instanceof Aborted)) throw error
        while (this.board.moveCount > moveCount) this.board.undo()
        // the first moves, searched in full, or better ones, are reliable
        if (top.length >= Math.min(count, moves.length)) best = top
        log?.(`depth ${depth} interrupted`)
        break
      }
      best = top
      moves = [...moves].sort(
        (a, b) => (scores.get(b) ?? -INFINITY) - (scores.get(a) ?? -INFINITY),
      )
      log?.(`depth ${depth}: score ${best[0].score}, ${this.nodes} nodes`)
      if (Math.abs(best[0].score) > WIN_BOUND || Date.now() > limits.soft) break
    }
    return { moves: best.map(({ move }) => move), score: best[0].score }
  }

  /**
   * Whether the opponent finds a win once the color to move has played the
   * move, deciding its reply as Master does, with that reply and its score
   *
   * @param durations the time limits of Master, in milliseconds from now:
   *                  see getLimits()
   * @param prefix moves played first, alternating from the color to move
   */
  refutes(move: number, durations: Durations, prefix: number[] = []) {
    let board = this.board
    for (let square of prefix) board.play(square, board.turn())
    try {
      return this.refutesHere(move, durations)
    } finally {
      for (let k = 0; k < prefix.length; k++) board.undo()
    }
  }

  private refutesHere(move: number, durations: Durations): Refutation {
    let board = this.board
    let color = board.turn()
    // a move which wins cannot be refuted
    if (board.threatAt(move, color) === Threat.FIVE) {
      return { refuted: false, score: -INFINITY, reply: -1 }
    }
    let start = Date.now()
    board.play(move, color)
    try {
      let root = this.analyzeRoot(start + durations.threats)
      if (root.decided && WINNING_REASONS.has(root.reason)) {
        return { refuted: true, score: INFINITY, reply: root.moves[0] }
      }
      if (root.moves.length === 0) {
        return { refuted: false, score: 0, reply: -1 }
      }
      let { moves, score } = this.searchRoot(root.moves, {
        soft: start + durations.soft,
        hard: start + durations.hard,
      })
      return { refuted: score > WIN_BOUND, score, reply: moves[0] }
    } finally {
      board.undo()
    }
  }
}

/** What the opponent of a move found, see refutes() */
export interface Refutation {
  /** whether the opponent found a win */
  refuted: boolean
  /** the score of the reply of the opponent, for the opponent */
  score: number
  /** the reply of the opponent, or -1 if there is none */
  reply: number
}

/** A root move and its score */
export interface Scored {
  move: number
  score: number
}

/** Add the move to the best moves, best first, keeping `count` of them */
export function insertTop(top: Scored[], scored: Scored, count: number) {
  let k = top.findIndex(({ score }) => score < scored.score)
  top.splice(k < 0 ? top.length : k, 0, scored)
  if (top.length > count) top.length = count
}

/** The reasons of analyzeRoot() which mean a win for the color to move */
const WINNING_REASONS = new Set(["five", "open four", "VCF", "VCT"])
