import {
  SHAPE_SCORE,
  SHAPE_TABLE,
  Threat,
  THREAT_BONUS,
  threatOf,
  WINDOW_TABLE,
} from "./patterns"

/** A square outside of the board, in the border around it */
const BORDER = 3
/** The width of the border: the farthest cell a line looks at */
const PAD = 4

/** The threat of every combination of four shapes a, b, c, d, at abcd in octal */
const THREAT_TABLE = new Uint8Array(8 ** 4)
for (let k = 0; k < 8 ** 4; k++) {
  THREAT_TABLE[k] = threatOf(k >> 9, (k >> 6) & 7, (k >> 3) & 7, k & 7)
}

// The weight of a window of five holding stones of a single color, by their
// number, for the static evaluation
export const EVAL_WEIGHT = [0, 1, 8, 40, 200, 0]

const SHAPE_SCORE_LOCAL = Int32Array.from(SHAPE_SCORE)
const THREAT_BONUS_LOCAL = Int32Array.from(THREAT_BONUS)

/** A pseudo-random generator, so that every worker gets the same keys */
function xorshift(seed: number) {
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return seed | 0
  }
}

/** The value of a window of five, positive for the first color */
function windowValue(black: number, white: number) {
  if (black > 0 && white > 0) return 0
  return EVAL_WEIGHT[black] - EVAL_WEIGHT[white]
}

/**
 * A board which keeps up to date, move after move, what playing on each
 * empty square would make for each color, the number of squares of each
 * threat, a static evaluation and a hash of the position.
 *
 * Squares are indexes in a grid with a border of 4 cells: see index().
 * Colors are 1 and 2.
 */
export class MasterBoard {
  readonly size: number
  readonly width: number
  /** the offsets of the four directions: across, down, and the diagonals */
  readonly directions: number[]
  /** 0: empty, 1 and 2: stones, 3: outside of the board */
  readonly cells: Int8Array
  /** at square * 8 + direction * 2 + color - 1: the shape along that line */
  readonly shape: Uint8Array
  /** same index: the weight of the windows of five, see WINDOW_TABLE */
  readonly windowWeight: Uint8Array
  /** at square * 2 + color - 1: the threat playing there makes */
  readonly threat: Uint8Array
  /** at (color - 1) * 9 + threat: how many empty squares make that threat */
  readonly threatCount: Int32Array
  /** the number of stones less than 3 squares away, across or diagonally */
  readonly near: Uint8Array
  /** the stones of each color in each window of five, by start * 4 + dir */
  private windowStones: Uint8Array[]
  private windowValid: Uint8Array
  /** the evaluation of the windows, positive when the first color leads */
  windowScore = 0
  hashLo = 0
  hashHi = 0
  private zobristLo: Int32Array
  private zobristHi: Int32Array
  /** the moves played, as squares, and their number */
  readonly moves: Int16Array
  moveCount = 0
  // the rectangle of the stones, in cells, and its past values
  minX: number
  maxX: number
  minY: number
  maxY: number
  private boundsHistory: Int16Array
  private buffer: Int16Array

  constructor(size: number) {
    this.size = size
    let width = size + 2 * PAD
    this.width = width
    this.directions = [1, width, width + 1, width - 1]
    let area = width * width
    this.cells = new Int8Array(area).fill(BORDER)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        this.cells[this.index(x, y)] = 0
      }
    }
    this.shape = new Uint8Array(area * 8)
    this.windowWeight = new Uint8Array(area * 8)
    this.threat = new Uint8Array(area * 2)
    this.threatCount = new Int32Array(18)
    this.near = new Uint8Array(area)
    this.windowStones = [new Uint8Array(area * 4), new Uint8Array(area * 4)]
    this.windowValid = new Uint8Array(area * 4)
    let random = xorshift(0x2545f491)
    this.zobristLo = new Int32Array(area * 2).map(random)
    this.zobristHi = new Int32Array(area * 2).map(random)
    this.moves = new Int16Array(area)
    this.boundsHistory = new Int16Array(area * 4)
    this.minX = this.minY = size
    this.maxX = this.maxY = -1
    this.buffer = new Int16Array(area)

    // every empty square starts without threat, then gets its own
    this.threatCount[0] = this.threatCount[9] = size * size

    for (let square = 0; square < area; square++) {
      if (this.cells[square] !== 0) continue
      for (let dir = 0; dir < 4; dir++) {
        let d = this.directions[dir]
        let valid = 1
        for (let k = 0; k < 5; k++) {
          if (this.cells[square + k * d] === BORDER) valid = 0
        }
        this.windowValid[square * 4 + dir] = valid
        this.updateLine(square, dir)
      }
      this.updateThreat(square)
    }
  }

  index(x: number, y: number) {
    return (y + PAD) * this.width + x + PAD
  }

  x(square: number) {
    return (square % this.width) - PAD
  }

  y(square: number) {
    return Math.floor(square / this.width) - PAD
  }

  /** The number of empty squares where the color makes the given threat */
  count(color: number, threat: number) {
    return this.threatCount[(color - 1) * 9 + threat]
  }

  /** The strongest threat the color can make in one move */
  maxThreat(color: number): number {
    let base = (color - 1) * 9
    for (let threat: number = Threat.FIVE; threat > 0; threat--) {
      if (this.threatCount[base + threat] > 0) return threat
    }
    return Threat.NONE
  }

  threatAt(square: number, color: number) {
    return this.threat[square * 2 + color - 1]
  }

  /** The shape of the line of the given direction, for the color */
  private updateLine(square: number, dir: number) {
    let cells = this.cells
    let d = this.directions[dir]
    let own1 = 0
    let blocked1 = 0
    let own2 = 0
    let blocked2 = 0
    for (let bit = 0; bit < 8; bit++) {
      let k = bit < 4 ? -(bit + 1) : bit - 3
      let value = cells[square + k * d]
      if (value === 0) continue
      let mask = 1 << bit
      if (value === 1) {
        own1 |= mask
        blocked2 |= mask
      } else if (value === 2) {
        own2 |= mask
        blocked1 |= mask
      } else {
        blocked1 |= mask
        blocked2 |= mask
      }
    }
    let i = square * 8 + dir * 2
    let key1 = own1 | (blocked1 << 8)
    let key2 = own2 | (blocked2 << 8)
    this.shape[i] = SHAPE_TABLE[key1]
    this.shape[i + 1] = SHAPE_TABLE[key2]
    this.windowWeight[i] = WINDOW_TABLE[key1]
    this.windowWeight[i + 1] = WINDOW_TABLE[key2]
  }

  private setThreat(square: number, color: number, threat: number) {
    let i = square * 2 + color - 1
    let base = (color - 1) * 9
    this.threatCount[base + this.threat[i]]--
    this.threat[i] = threat
    this.threatCount[base + threat]++
  }

  private updateThreat(square: number) {
    let s = this.shape
    let i = square * 8
    this.setThreat(
      square,
      1,
      THREAT_TABLE[(s[i] << 9) | (s[i + 2] << 6) | (s[i + 4] << 3) | s[i + 6]],
    )
    this.setThreat(
      square,
      2,
      THREAT_TABLE[
        (s[i + 1] << 9) | (s[i + 3] << 6) | (s[i + 5] << 3) | s[i + 7]
      ],
    )
  }

  /** Update the windows of five holding the square */
  private updateWindows(square: number, color: number, delta: number) {
    let [black, white] = this.windowStones
    let own = this.windowStones[color - 1]
    for (let dir = 0; dir < 4; dir++) {
      let d = this.directions[dir]
      for (let k = 0; k < 5; k++) {
        let w = (square - k * d) * 4 + dir
        if (!this.windowValid[w]) continue
        this.windowScore -= windowValue(black[w], white[w])
        own[w] += delta
        this.windowScore += windowValue(black[w], white[w])
      }
    }
  }

  /** Update the squares on the four lines of the square */
  private updateAround(square: number) {
    let cells = this.cells
    for (let dir = 0; dir < 4; dir++) {
      let d = this.directions[dir]
      for (let k = -4; k <= 4; k++) {
        let q = square + k * d
        if (k === 0 || cells[q] !== 0) continue
        this.updateLine(q, dir)
        this.updateThreat(q)
      }
    }
  }

  private updateNear(square: number, delta: number) {
    let w = this.width
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        this.near[square + dy * w + dx] += delta
      }
    }
  }

  play(square: number, color: number) {
    let b = this.moveCount * 4
    this.boundsHistory[b] = this.minX
    this.boundsHistory[b + 1] = this.maxX
    this.boundsHistory[b + 2] = this.minY
    this.boundsHistory[b + 3] = this.maxY
    let x = this.x(square)
    let y = this.y(square)
    if (x < this.minX) this.minX = x
    if (x > this.maxX) this.maxX = x
    if (y < this.minY) this.minY = y
    if (y > this.maxY) this.maxY = y

    this.setThreat(square, 1, Threat.NONE)
    this.setThreat(square, 2, Threat.NONE)
    // an occupied square counts as no threat, which the counts leave out
    this.threatCount[0]--
    this.threatCount[9]--
    this.cells[square] = color
    this.updateWindows(square, color, 1)
    this.updateAround(square)
    this.updateNear(square, 1)
    let z = square * 2 + color - 1
    this.hashLo ^= this.zobristLo[z]
    this.hashHi ^= this.zobristHi[z]
    this.moves[this.moveCount++] = square
  }

  undo() {
    let square = this.moves[--this.moveCount]
    let color = this.cells[square]
    let z = square * 2 + color - 1
    this.hashLo ^= this.zobristLo[z]
    this.hashHi ^= this.zobristHi[z]
    this.updateNear(square, -1)
    this.cells[square] = 0
    this.updateWindows(square, color, -1)
    this.updateAround(square)
    for (let dir = 0; dir < 4; dir++) {
      this.updateLine(square, dir)
    }
    this.threatCount[0]++
    this.threatCount[9]++
    this.updateThreat(square)

    let b = this.moveCount * 4
    this.minX = this.boundsHistory[b]
    this.maxX = this.boundsHistory[b + 1]
    this.minY = this.boundsHistory[b + 2]
    this.maxY = this.boundsHistory[b + 3]
  }

  /** The color to play */
  turn() {
    return (this.moveCount % 2) + 1
  }

  /**
   * Write in `out` the empty squares at most 2 squares away from a stone, and
   * return their number
   */
  candidates(out: Int16Array) {
    let n = 0
    let size = this.size
    let x0 = Math.max(0, this.minX - 2)
    let x1 = Math.min(size - 1, this.maxX + 2)
    let y0 = Math.max(0, this.minY - 2)
    let y1 = Math.min(size - 1, this.maxY + 2)
    for (let y = y0; y <= y1; y++) {
      let square = this.index(x0, y)
      for (let x = x0; x <= x1; x++, square++) {
        if (this.cells[square] === 0 && this.near[square] > 0) {
          out[n++] = square
        }
      }
    }
    return n
  }

  /**
   * The empty squares where the color makes at least the given threat.
   * Only squares near stones can make a threat.
   */
  squaresWithThreat(color: number, minimum: number, out: Int16Array) {
    let n = 0
    let size = this.size
    let x0 = Math.max(0, this.minX - 4)
    let x1 = Math.min(size - 1, this.maxX + 4)
    let y0 = Math.max(0, this.minY - 4)
    let y1 = Math.min(size - 1, this.maxY + 4)
    let i = color - 1
    for (let y = y0; y <= y1; y++) {
      let square = this.index(x0, y)
      for (let x = x0; x <= x1; x++, square++) {
        if (
          this.cells[square] === 0 &&
          this.threat[square * 2 + i] >= minimum
        ) {
          out[n++] = square
        }
      }
    }
    return n
  }

  /** The first empty square where the color makes a five, or -1 */
  findFive(color: number) {
    if (this.count(color, Threat.FIVE) === 0) return -1
    let n = this.squaresWithThreat(color, Threat.FIVE, this.buffer)
    return n > 0 ? this.buffer[0] : -1
  }

  /**
   * The square completing a five for the color on the lines of the given
   * square, other than `except`, or -1
   */
  fiveAround(square: number, color: number, except = -1) {
    let cells = this.cells
    for (let dir = 0; dir < 4; dir++) {
      let d = this.directions[dir]
      for (let k = -4; k <= 4; k++) {
        let q = square + k * d
        if (
          q !== except &&
          cells[q] === 0 &&
          this.threat[q * 2 + color - 1] === Threat.FIVE
        ) {
          return q
        }
      }
    }
    return -1
  }

  /** The value of playing on the square for the color, to order the moves */
  squareScore(square: number, color: number) {
    let i = square * 8 + color - 1
    let s = this.shape
    let w = this.windowWeight
    return (
      SHAPE_SCORE_LOCAL[s[i]] +
      SHAPE_SCORE_LOCAL[s[i + 2]] +
      SHAPE_SCORE_LOCAL[s[i + 4]] +
      SHAPE_SCORE_LOCAL[s[i + 6]] +
      w[i] +
      w[i + 2] +
      w[i + 4] +
      w[i + 6] +
      THREAT_BONUS_LOCAL[this.threat[square * 2 + color - 1]]
    )
  }
}
