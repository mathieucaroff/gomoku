// The shapes a stone makes along one line, precomputed for every
// neighbourhood of 4 squares on each side of an empty square.

/** What playing on an empty square makes along one line, weakest first */
export const Shape = {
  NONE: 0,
  /** a two that can only become a closed three */
  TWO: 1,
  /** a two that can become an open three */
  OPEN_TWO: 2,
  /** a three that can only become a closed four */
  THREE: 3,
  /** a three that can become an open four */
  OPEN_THREE: 4,
  /** a four: a single square completes a five */
  FOUR: 5,
  /** two or more squares complete a five: it cannot be blocked */
  OPEN_FOUR: 6,
  FIVE: 7,
} as const

/**
 * What playing on an empty square makes, over its four lines, weakest first.
 * From WIN_NEXT on, the threat cannot be answered, except by a five.
 */
export const Threat = {
  NONE: 0,
  OPEN_TWO: 1,
  THREE: 2,
  /** an open three, which threatens an open four */
  OPEN_THREE: 3,
  /** a four, which must be blocked at once */
  FOUR: 4,
  /** two open threes */
  THREE_THREE: 5,
  /** a four and an open three */
  FOUR_THREE: 6,
  /** an open four, or two fours: a five follows */
  WIN_NEXT: 7,
  FIVE: 8,
} as const

const CENTER = 4
const LENGTH = 9
const EMPTY = 0
const OWN = 1
const BLOCKED = 2

/** The cells of a line: its base-3 code, from the cell 0 */
function encode(line: number[]) {
  let code = 0
  for (let k = LENGTH - 1; k >= 0; k--) {
    code = code * 3 + line[k]
  }
  return code
}

/**
 * The empty squares that complete a five with the center, which is own.
 * Every window of five of the 9 cells contains the center.
 */
function winningSquares(line: number[]) {
  let squares = new Set<number>()
  let five = false
  for (let start = 0; start + 5 <= LENGTH; start++) {
    let empty = -1
    let emptyCount = 0
    let blocked = false
    for (let k = start; k < start + 5; k++) {
      if (line[k] === BLOCKED) {
        blocked = true
        break
      }
      if (line[k] === EMPTY) {
        empty = k
        emptyCount++
      }
    }
    if (blocked) continue
    if (emptyCount === 0) five = true
    if (emptyCount === 1) squares.add(empty)
  }
  return { five, count: squares.size }
}

const memo = new Map<number, number>()

/** The shape of a line whose center is own */
function shapeOf(line: number[]): number {
  let code = encode(line)
  let known = memo.get(code)
  if (known !== undefined) return known
  let { five, count } = winningSquares(line)
  let shape: number
  if (five) {
    shape = Shape.FIVE
  } else if (count >= 2) {
    shape = Shape.OPEN_FOUR
  } else if (count === 1) {
    shape = Shape.FOUR
  } else {
    // the best shape one more stone can make
    let best: number = Shape.NONE
    for (let k = 0; k < LENGTH; k++) {
      if (line[k] !== EMPTY) continue
      line[k] = OWN
      let next = shapeOf(line)
      line[k] = EMPTY
      if (next > best) best = next
    }
    shape =
      best === Shape.OPEN_FOUR
        ? Shape.OPEN_THREE
        : best === Shape.FOUR
          ? Shape.THREE
          : best === Shape.OPEN_THREE
            ? Shape.OPEN_TWO
            : best === Shape.THREE
              ? Shape.TWO
              : Shape.NONE
  }
  memo.set(code, shape)
  return shape
}

// The weight of a window of five free of the opponent, by its own stones,
// counting the stone played
const WINDOW_WEIGHT = [0, 1, 3, 9, 27, 81]

/**
 * Indexed by own | blocked << 8, where the 8 bits are the cells around the
 * square, nearest first on each side: bits 0 to 3 for the cells -1 to -4,
 * bits 4 to 7 for the cells 1 to 4
 */
export const SHAPE_TABLE = new Uint8Array(1 << 16)
/** The sum of the weights of the windows of five the stone would be in */
export const WINDOW_TABLE = new Uint8Array(1 << 16)

/** The cell of the line, from 0 to 8, of each bit */
export const BIT_CELL = [3, 2, 1, 0, 5, 6, 7, 8]

function buildTables() {
  let line = new Array<number>(LENGTH).fill(EMPTY)
  line[CENTER] = OWN
  for (let combination = 0; combination < 3 ** 8; combination++) {
    let own = 0
    let blocked = 0
    let rest = combination
    for (let bit = 0; bit < 8; bit++) {
      let value = rest % 3
      rest = Math.floor(rest / 3)
      line[BIT_CELL[bit]] = value
      if (value === OWN) own |= 1 << bit
      if (value === BLOCKED) blocked |= 1 << bit
    }
    let index = own | (blocked << 8)
    SHAPE_TABLE[index] = shapeOf(line)
    let windows = 0
    for (let start = 0; start + 5 <= LENGTH; start++) {
      let stones = 0
      let free = true
      for (let k = start; k < start + 5; k++) {
        if (line[k] === BLOCKED) free = false
        if (line[k] === OWN) stones++
      }
      if (free) windows += WINDOW_WEIGHT[stones]
    }
    WINDOW_TABLE[index] = Math.min(255, windows)
  }
  memo.clear()
}
buildTables()

/** The threat of a square, from the shapes on its four lines */
export function threatOf(a: number, b: number, c: number, d: number): number {
  let five = 0
  let openFour = 0
  let four = 0
  let openThree = 0
  let three = 0
  let openTwo = 0
  for (let shape of [a, b, c, d]) {
    if (shape === Shape.FIVE) five++
    else if (shape === Shape.OPEN_FOUR) openFour++
    else if (shape === Shape.FOUR) four++
    else if (shape === Shape.OPEN_THREE) openThree++
    else if (shape === Shape.THREE) three++
    else if (shape === Shape.OPEN_TWO) openTwo++
  }
  if (five) return Threat.FIVE
  if (openFour || four >= 2) return Threat.WIN_NEXT
  if (four && openThree) return Threat.FOUR_THREE
  if (openThree >= 2) return Threat.THREE_THREE
  if (four) return Threat.FOUR
  if (openThree) return Threat.OPEN_THREE
  if (three) return Threat.THREE
  if (openTwo) return Threat.OPEN_TWO
  return Threat.NONE
}

/** The value of a shape, to order the moves */
export const SHAPE_SCORE = [0, 3, 10, 14, 60, 70, 2_000, 100_000]
/** The bonus of a threat combining several lines, to order the moves */
export const THREAT_BONUS = [0, 0, 0, 0, 0, 900, 2_500, 6_000, 0]
