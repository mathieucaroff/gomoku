import { describe, expect, test } from "bun:test"
import { position } from "../../testing"
import { positionToString } from "../../utils"
import { MasterEngine } from "."
import { plausibleMoves, searchInParallel } from "./parallel"

const timing = { target: 500, hard: 900 }

function bestMoves(moves: string, size = 15) {
  let { board, moveHistory } = position(moves, size)
  let beginning = Date.now()
  let { moveArray } = new MasterEngine(
    board,
    moveHistory,
    false,
    timing,
  ).getMove(() => 1, beginning)
  return moveArray.map(positionToString)
}

describe("the master engine", () => {
  test("blocks an open three", () => {
    // white has F8 G8 H8, open on both sides; black has scattered stones
    let moves = bestMoves("C3 F8 M12 G8 C12 H8")
    expect(moves).toHaveLength(1)
    expect(["E8", "I8", "D8", "J8"]).toContain(moves[0])
  })

  test("plays a double four", () => {
    // black: F6 G6 H6 blocked by E6, and K7 K8 K9 blocked by K10; K6 makes
    // two fours
    let moves = bestMoves("F6 E6 G6 K10 H6 A1 K7 A15 K8 O1 K9 O15")
    expect(moves).toContain("K6")
  })

  test("finds a win by a sequence of fours", () => {
    // black: E5 F5 G5 blocked by D5, H8 H9 blocked by H10, and I7 J7. H5
    // is a four, blocked at I5, then H7 a four blocked at H6, which leaves
    // G7 H7 I7 J7 open on both sides
    let moves = bestMoves("E5 D5 F5 H10 G5 A1 H8 A15 H9 O1 I7 O15 J7 O8")
    expect(moves).toEqual(["H5"])
  })
})

describe("the parallel search", () => {
  test("answers in time with a legal move", async () => {
    let { moveHistory } = position("H8 I9 H10 J8 G9 G10", 15)
    let beginning = Date.now()
    let { gameover, moveArray } = await searchInParallel(
      15,
      moveHistory,
      beginning,
      false,
      timing,
    )
    expect(Date.now() - beginning).toBeLessThan(timing.hard + 400)
    expect(gameover).toBe(false)
    expect(moveArray).toHaveLength(1)
    let played = moveHistory.map(positionToString)
    expect(played).not.toContain(positionToString(moveArray[0]))
  })
})

describe("the plausible moves", () => {
  test("verifies the weakest of them one move deeper", async () => {
    let { moveHistory } = position("H8 H9 I8 G8 I9 I7 J10 K11 J9 J8", 15)
    let phases = new Set<string>()
    let short = { target: 300, hard: 450 }
    let { moveArray } = await plausibleMoves(
      15,
      moveHistory,
      Date.now(),
      false,
      (phase) => phases.add(phase),
      short,
    )
    expect([...phases]).toEqual(["checking", "verifying"])
    expect(moveArray.length).toBeGreaterThan(0)
    let played = moveHistory.map(positionToString)
    for (let move of moveArray) {
      expect(played).not.toContain(positionToString(move))
    }
  }, 60_000)
})
