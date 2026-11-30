import { describe, expect, test } from "bun:test"
import {
  findWinningLines,
  getBoard,
  getOpeningMoveArray,
  getTurn,
  isDraw,
  parseBoardSize,
} from "./board"
import { GomokuAiOne } from "./core/gomokuAiOne"
import { position } from "./testing"
import { positionToString } from "./utils"

describe("parseBoardSize", () => {
  test("keeps a valid size", () => {
    expect(parseBoardSize(15)).toBe(15)
    expect(parseBoardSize("13")).toBe(13)
  })
  test("rounds and clamps to 5..26", () => {
    expect(parseBoardSize(14.6)).toBe(15)
    expect(parseBoardSize(2)).toBe(5)
    expect(parseBoardSize(40)).toBe(26)
  })
  test("falls back to 19 for non-numbers", () => {
    expect(parseBoardSize("abc")).toBe(19)
    expect(parseBoardSize(true)).toBe(19)
    expect(parseBoardSize(undefined)).toBe(19)
  })
})

describe("getBoard and getTurn", () => {
  test("place the moves alternately, first player first", () => {
    let moveHistory = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 3 },
    ]
    let board = getBoard(moveHistory, 5)
    expect(board.length).toBe(5)
    expect(board[0][0]).toBe(1)
    expect(board[0][1]).toBe(2)
    expect(board[3][2]).toBe(1)
    expect(getTurn(moveHistory)).toBe(2)
    expect(getTurn([])).toBe(1)
  })
})

describe("getOpeningMoveArray", () => {
  test("is the 5x5 area at the center", () => {
    let moves = getOpeningMoveArray(19)
    expect(moves.length).toBe(25)
    expect(moves[0]).toEqual({ x: 7, y: 7 })
    expect(moves[24]).toEqual({ x: 11, y: 11 })
  })
  test("covers the whole of a 5x5 board", () => {
    expect(getOpeningMoveArray(5)[0]).toEqual({ x: 0, y: 0 })
    expect(getOpeningMoveArray(5)[24]).toEqual({ x: 4, y: 4 })
  })
})

describe("findWinningLines", () => {
  let winning = (moves: string) =>
    findWinningLines(position(moves).board).map(positionToString).sort()

  test("finds nothing without five in a row", () => {
    expect(winning("A1 A2 B1 B2 C1 C2 D1 D2")).toEqual([])
  })
  test("finds a row", () => {
    expect(winning("A1 A2 B1 B2 C1 C2 D1 D2 E1")).toEqual([
      "A1",
      "B1",
      "C1",
      "D1",
      "E1",
    ])
  })
  test("finds a column of the second player", () => {
    expect(winning("A1 S15 C1 S16 E1 S17 G1 S18 I1 S19")).toEqual([
      "S15",
      "S16",
      "S17",
      "S18",
      "S19",
    ])
  })
  test("finds both diagonals", () => {
    expect(winning("A1 S1 B2 S3 C3 S5 D4 S7 E5")).toEqual([
      "A1",
      "B2",
      "C3",
      "D4",
      "E5",
    ])
    expect(winning("A5 S1 B4 S3 C3 S5 D2 S7 E1")).toEqual([
      "A5",
      "B4",
      "C3",
      "D2",
      "E1",
    ])
  })
  test("counts an overline of six as a win, as the engines do", () => {
    expect(winning("A1 A3 B1 B3 C1 C3 E1 E3 F1 F3 D1").length).toBe(6)
  })
  test("finds two lines completed by the same move", () => {
    let moves = "A1 S1 B1 S3 C1 S5 D1 S7 E2 S9 E3 S11 E4 S13 E5 S15 E1"
    // E1 belongs to both lines
    expect(new Set(winning(moves)).size).toBe(9)
  })
})

describe("isDraw", () => {
  test("is false on an empty board", () => {
    expect(isDraw(getBoard([], 19))).toBe(false)
  })

  test("agrees with AI One finding no move, on random games", () => {
    // AI One returns no move exactly when nobody can complete a line
    let random = seededRandom(42)
    for (let game = 0; game < 100; game++) {
      let size = 5 + (game % 3)
      let free = []
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          free.push({ x, y })
        }
      }
      free.sort(() => random() - 0.5)
      let moveHistory = []
      for (let move of free) {
        moveHistory.push(move)
        let board = getBoard(moveHistory, size)
        if (findWinningLines(board).length > 0) {
          break
        }
        let engine = new GomokuAiOne(
          getBoard(moveHistory, size),
          getTurn(moveHistory),
          moveHistory,
        ).getMove()
        expect(isDraw(board)).toBe(engine.moveArray.length === 0)
      }
    }
  })
})

/** A deterministic random number generator, so the test always plays the same games */
function seededRandom(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31
    return seed / 2 ** 31
  }
}
