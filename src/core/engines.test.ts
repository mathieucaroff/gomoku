import { describe, expect, test } from "bun:test"
import { position } from "../testing"
import { Engine } from "../type"
import { positionToString } from "../utils"
import { createEngine } from "./createEngine"

/** The moves the engine considers best, as text such as "N10" */
function bestMoves(engine: Engine, moves: string, size = 19) {
  let { board, turn, moveHistory } = position(moves, size)
  let beginning = Date.now()
  // a generous time, so slow machines get the same answer
  let remaining = () => 1 + (beginning - Date.now()) / 10_000
  let { gameover, moveArray } = createEngine(
    engine,
    board,
    turn,
    moveHistory,
    false,
    // a short time, enough for these positions
    { target: 400, hard: 800 },
  ).getMove(remaining, beginning)
  return { gameover, moves: moveArray.map(positionToString) }
}

const attackingEngines: Engine[] = [
  "basicOne",
  "basicTwo",
  "pvsOne",
  "pvsTwo",
  "master",
]
const allEngines: Engine[] = [...attackingEngines, "defensiveOne"]

describe("every engine", () => {
  for (let engine of allEngines) {
    test(`${engine} opens in the center of the board`, () => {
      let { moves } = bestMoves(engine, "")
      expect(moves.length).toBeGreaterThan(0)
      for (let move of moves) {
        expect(["H", "I", "J", "K", "L"]).toContain(move[0])
        expect(+move.slice(1)).toBeGreaterThanOrEqual(8)
        expect(+move.slice(1)).toBeLessThanOrEqual(12)
      }
    })

    test(`${engine} blocks a four of the opponent`, () => {
      // white has A1 to A4, black must play A5
      let { moves } = bestMoves(engine, "J10 A1 K12 A2 H8 A3 L14 A4")
      expect(moves).toEqual(["A5"])
    })

    test(`${engine} sees a game that is over`, () => {
      let { gameover, moves } = bestMoves(engine, "A1 A2 B1 B2 C1 C2 D1 D2 E1")
      expect(gameover).toBe(true)
      expect(moves).toEqual([])
    })

    test(`${engine} plays on a 5x5 board`, () => {
      let { moves } = bestMoves(engine, "C3", 5)
      expect(moves.length).toBeGreaterThan(0)
      expect(moves).not.toContain("C3")
    })
  }
})

describe("attacking engines", () => {
  for (let engine of attackingEngines) {
    test(`${engine} completes its own four rather than blocking`, () => {
      // black has J10 to M10 with N10 free; white has A1 to A4
      let { moves } = bestMoves(engine, "J10 A1 K10 A2 L10 A3 M10 A4")
      expect(moves).toContain("N10")
      expect(moves).not.toContain("A5")
    })
  }
})
