import { describe, expect, test } from "bun:test"
import { MasterBoard } from "./board"
import { BIT_CELL, Shape, SHAPE_TABLE, Threat } from "./patterns"

/**
 * The shape of playing at the center (`*`) of a line of 9 cells: `X` own,
 * `O` opponent, `#` edge, `.` empty
 */
function shape(line: string) {
  expect(line.length).toBe(9)
  expect(line[4]).toBe("*")
  let own = 0
  let blocked = 0
  for (let bit = 0; bit < 8; bit++) {
    let cell = line[BIT_CELL[bit]]
    if (cell === "X") own |= 1 << bit
    if (cell === "O" || cell === "#") blocked |= 1 << bit
  }
  return SHAPE_TABLE[own | (blocked << 8)]
}

describe("shapes", () => {
  test("fives, including overlines", () => {
    expect(shape("..XX*XX..")).toBe(Shape.FIVE)
    expect(shape("XXXX*X...")).toBe(Shape.FIVE)
  })

  test("fours", () => {
    expect(shape("...X*XX..")).toBe(Shape.OPEN_FOUR)
    expect(shape("..OX*XX..")).toBe(Shape.FOUR)
    expect(shape("...X*X.X.")).toBe(Shape.FOUR)
    // two fives on one line: X_XXX_X
    expect(shape(".X.X*X.X.")).toBe(Shape.OPEN_FOUR)
  })

  test("threes", () => {
    expect(shape("....*XX..")).toBe(Shape.OPEN_THREE)
    expect(shape("...X*.X..")).toBe(Shape.OPEN_THREE)
    expect(shape("...O*XX..")).toBe(Shape.THREE)
    // an open three against the edge cannot become an open four
    expect(shape("###.*XX.O")).toBe(Shape.THREE)
  })

  test("twos and nothing", () => {
    expect(shape("....*X...")).toBe(Shape.OPEN_TWO)
    expect(shape("...O*X...")).toBe(Shape.TWO)
    expect(shape("....*....")).toBe(Shape.NONE)
    // no room for a five
    expect(shape("##O.*XO..")).toBe(Shape.NONE)
  })
})

/** Everything the board keeps up to date, to compare two boards */
function snapshot(board: MasterBoard) {
  return {
    cells: [...board.cells],
    shape: [...board.shape],
    windowWeight: [...board.windowWeight],
    threat: [...board.threat],
    threatCount: [...board.threatCount],
    near: [...board.near],
    windowScore: board.windowScore,
    hash: [board.hashLo, board.hashHi],
    bounds: [board.minX, board.maxX, board.minY, board.maxY],
  }
}

describe("the incremental board", () => {
  test("is the same after playing and undoing moves", () => {
    let random = 12345
    let next = (n: number) => {
      random = (random * 1103515245 + 12345) & 0x7fffffff
      return random % n
    }
    for (let game = 0; game < 20; game++) {
      let size = 7 + next(13)
      let board = new MasterBoard(size)
      let replay = () => {
        let fresh = new MasterBoard(size)
        for (let k = 0; k < board.moveCount; k++) {
          fresh.play(board.moves[k], (k % 2) + 1)
        }
        return fresh
      }
      for (let move = 0; move < size * 2; move++) {
        let square = board.index(next(size), next(size))
        if (board.cells[square] !== 0) continue
        board.play(square, board.turn())
        // a few moves played and undone
        let before = snapshot(board)
        let tried = 0
        for (let k = 0; k < 3; k++) {
          let other = board.index(next(size), next(size))
          if (board.cells[other] === 0) {
            board.play(other, board.turn())
            tried++
          }
        }
        for (let k = 0; k < tried; k++) board.undo()
        expect(snapshot(board)).toEqual(before)
      }
      expect(snapshot(board)).toEqual(snapshot(replay()))
    }
  })

  test("counts the threats", () => {
    let board = new MasterBoard(15)
    // black: an open three in a row, white: two scattered stones
    for (let [x, y] of [
      [5, 7],
      [2, 12],
      [6, 7],
      [12, 2],
      [7, 7],
    ]) {
      board.play(board.index(x, y), board.turn())
    }
    // both ends make an open four, the farther squares a four
    expect(board.count(1, Threat.WIN_NEXT)).toBe(2)
    expect(board.count(1, Threat.FOUR)).toBe(2)
    expect(board.maxThreat(1)).toBe(Threat.WIN_NEXT)
    expect(board.maxThreat(2)).toBe(Threat.OPEN_TWO)
    expect(board.windowScore).toBeGreaterThan(0)
  })
})
