import { describe, expect, test } from "bun:test"
import { getBoard, isDraw } from "../board"
import { position } from "../testing"
import { Turn } from "../type"
import { evaluate } from "./evaluate"

let evaluation = (moves: string) => {
  let { board, turn } = position(moves)
  return evaluate(board, turn)
}

describe("evaluate", () => {
  test("is 0 on an empty board", () => {
    expect(evaluate(getBoard([], 19), 1)).toBe(0)
  })
  test("is 1 when the first player has five in a row", () => {
    expect(evaluation("J10 A1 K10 A3 L10 A5 M10 A7 N10")).toBe(1)
  })
  test("is -1 when the second player has five in a row", () => {
    expect(evaluation("A1 J10 A3 K10 A5 L10 A7 M10 S19 N10")).toBe(-1)
  })
  test("is decisive for a four of the player to move", () => {
    expect(evaluation("J10 A1 K10 A3 L10 A5 M10 S19")).toBe(0.95)
  })
  test("is decisive for an open four, which cannot be blocked", () => {
    expect(evaluation("J10 A1 K10 A3 L10 A5 M10")).toBe(0.9)
  })
  test("favors the player with an open three", () => {
    let score = evaluation("J10 A1 K10 A3 L10")
    expect(score).toBeGreaterThan(0.2)
    expect(score).toBeLessThan(0.9)
  })
  test("is antisymmetric: swapping the colors negates it", () => {
    let { board, turn } = position("J10 K11 K10 L12 H9 J12 L10")
    let swapped = board.map((row) =>
      row.map((square) => (square === 0 ? 0 : 3 - square)),
    ) as typeof board
    expect(evaluate(swapped, (3 - turn) as Turn)).toBeCloseTo(
      -evaluate(board, turn),
      10,
    )
  })
  test("is 0 when nobody can complete a line any more", () => {
    // on a 5x5 board, a stone of each color in every line of five
    let { board, turn } = position(
      "C1 D1 D2 E4 B2 A2 A5 A4 E3 E1 B4 D5 C3 E5 C4 B5 C5 B3 D4 A3 D3 C2",
      5,
    )
    expect(isDraw(board)).toBe(true)
    expect(evaluate(board, turn)).toBe(0)
  })
})
