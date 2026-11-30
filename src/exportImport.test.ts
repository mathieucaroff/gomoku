import { describe, expect, test } from "bun:test"
import { exportGame, importGame } from "./exportImport"

describe("exportGame", () => {
  test("writes one line per pair of moves", () => {
    let moves = [
      { x: 9, y: 9 },
      { x: 10, y: 10 },
      { x: 0, y: 18 },
    ]
    expect(exportGame(moves)).toBe("J10 K11\nA19 ")
  })
})

describe("importGame", () => {
  test("reads back what exportGame writes", () => {
    let moves = [
      { x: 0, y: 0 },
      { x: 18, y: 18 },
      { x: 3, y: 4 },
    ]
    expect(importGame(exportGame(moves), 19)).toEqual(moves)
  })
  test("accepts any separators, several in a row, and lower case", () => {
    expect(importGame("a1  B2\n\nc3_D4+E5", 19)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
      { x: 4, y: 4 },
    ])
  })
  test("reads an empty text as no move", () => {
    expect(importGame("", 19)).toEqual([])
    expect(importGame("  \n", 19)).toEqual([])
  })
  test("rejects what is not a move", () => {
    expect(() => importGame("A1 B", 19)).toThrow('move 2: "B"')
    expect(() => importGame("A1 11", 19)).toThrow('move 2: "11"')
  })
  test("rejects a move outside of the board", () => {
    expect(() => importGame("A1 P1", 15)).toThrow(
      "Move 2 (P1) is outside of the 15x15 board",
    )
    expect(() => importGame("A16", 15)).toThrow("outside of the 15x15 board")
  })
  test("rejects a move on an occupied square, however it is written", () => {
    expect(() => importGame("A1 B2 a01", 19)).toThrow(
      "Move 3 (A1) plays on an occupied square",
    )
  })
})
