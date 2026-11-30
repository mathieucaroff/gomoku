import { describe, expect, test } from "bun:test"
import { importGame } from "../exportImport"
import { GameState } from "./state"
import {
  getAnnouncement,
  getGameView,
  getScoreBarDisplay,
  getSquareLabel,
  getUndoCount,
  isHumanTurn,
} from "./view"

function makeState(moves: string, changes: Partial<GameState> = {}) {
  let state: GameState = {
    theme: "system",
    engine: "basicOne",
    secondEngine: "same",
    versus: "humanHuman",
    size: 19,
    moveNumbers: false,
    scoreBar: "always",
    moveHistory: importGame(moves, changes.size ?? 19),
    viewLength: null,
    hintFor: null,
    hint: null,
    modalClosedFor: null,
    pending: null,
    importExportGame: "",
    importError: "",
  }
  return { ...state, ...changes }
}

describe("isHumanTurn", () => {
  test("follows the game mode", () => {
    expect(isHumanTurn("humanHuman", 1)).toBe(true)
    expect(isHumanTurn("humanHuman", 2)).toBe(true)
    expect(isHumanTurn("humanAi", 1)).toBe(true)
    expect(isHumanTurn("humanAi", 2)).toBe(false)
    expect(isHumanTurn("aiHuman", 1)).toBe(false)
    expect(isHumanTurn("aiHuman", 2)).toBe(true)
    expect(isHumanTurn("aiAi", 1)).toBe(false)
    expect(isHumanTurn("aiAi", 2)).toBe(false)
  })
})

describe("getUndoCount", () => {
  test("is 1 between humans", () => {
    expect(getUndoCount("humanHuman", 4)).toBe(1)
  })
  test("goes back to the previous human turn against the AI", () => {
    // human first: the human plays at even lengths
    expect(getUndoCount("humanAi", 4)).toBe(2) // the AI just played
    expect(getUndoCount("humanAi", 3)).toBe(1) // the AI is thinking
    // AI first: the human plays at odd lengths
    expect(getUndoCount("aiHuman", 3)).toBe(2)
    expect(getUndoCount("aiHuman", 2)).toBe(1)
  })
})

describe("getGameView", () => {
  test("follows the live game", () => {
    let view = getGameView(makeState("J10 K11 J11"))
    expect(view.turn).toBe(2)
    expect(view.isReplaying).toBe(false)
    expect(view.shownLength).toBe(3)
    expect(view.lastPlay).toEqual({ x: 9, y: 10 })
    expect(view.moveNumberGrid[10][9]).toBe(3)
    expect(view.gameover).toBe(false)
    expect(view.draw).toBe(false)
  })

  test("shows an earlier position when replaying", () => {
    let view = getGameView(makeState("J10 K11 J11", { viewLength: 1 }))
    expect(view.isReplaying).toBe(true)
    expect(view.shownLength).toBe(1)
    expect(view.shownTurn).toBe(2)
    expect(view.shownBoard[10][10]).toBe(0) // K11 is not played yet
    expect(view.board[10][10]).toBe(2) // but is in the live game
  })

  test("finds the end of the game and the winning line", () => {
    let view = getGameView(makeState("A1 A2 B1 B2 C1 C2 D1 D2 E1"))
    expect(view.gameover).toBe(true)
    expect(view.winningGrid[0].slice(0, 6)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ])
  })

  test("only shows the hint and the tapped square for their position", () => {
    let state = makeState("J10")
    let current = { ...state, hintFor: state.moveHistory }
    expect(getGameView(current).hintIsCurrent).toBe(true)
    expect(getGameView(current).hintIsPending).toBe(true)
    let outdated = { ...state, hintFor: [] }
    expect(getGameView(outdated).hintIsCurrent).toBe(false)

    let pending = {
      position: { x: 0, y: 0 },
      forHistory: state.moveHistory,
      forLength: 1,
    }
    expect(getGameView({ ...state, pending }).pending).toEqual({ x: 0, y: 0 })
    let otherLength = { ...pending, forLength: 0 }
    expect(getGameView({ ...state, pending: otherLength }).pending).toBeNull()
  })
})

describe("getScoreBarDisplay", () => {
  let none = { isOver: false, isReplaying: false, isAiVsAi: false }

  test("always shows, or never, the score bar", () => {
    expect(getScoreBarDisplay("always", none)).toBe("shown")
    expect(getScoreBarDisplay("hidden", { ...none, isOver: true })).toBe(
      "absent",
    )
  })
  test("smart only shows it after the game, when replaying, or between AIs", () => {
    expect(getScoreBarDisplay("smart", none)).toBe("hidden")
    expect(getScoreBarDisplay("smart", { ...none, isOver: true })).toBe("shown")
    expect(getScoreBarDisplay("smart", { ...none, isReplaying: true })).toBe(
      "shown",
    )
    expect(getScoreBarDisplay("smart", { ...none, isAiVsAi: true })).toBe(
      "shown",
    )
  })
  test("smart follows the game mode and the end of the game", () => {
    let smart = (
      moves: string,
      versus: GameState["versus"],
      viewLength: number | null = null,
    ) =>
      getGameView(makeState(moves, { versus, scoreBar: "smart", viewLength }))
        .scoreBar
    expect(smart("J10", "humanAi")).toBe("hidden") // the AI thinks
    expect(smart("J10 K11", "humanAi")).toBe("hidden") // the human plays
    expect(smart("J10 K11", "humanHuman")).toBe("hidden")
    expect(smart("J10 K11", "aiAi")).toBe("shown")
    expect(smart("J10 K11", "humanAi", 1)).toBe("shown") // replaying
    let won = "A1 A2 B1 B2 C1 C2 D1 D2 E1"
    expect(smart(won, "humanAi")).toBe("shown")
  })
})

describe("getAnnouncement", () => {
  let announce = (state: GameState) =>
    getAnnouncement(state, getGameView(state))

  test("is empty before the first move", () => {
    expect(announce(makeState(""))).toBe("")
  })
  test("tells the last move", () => {
    expect(announce(makeState("J10 K11 J11"))).toBe("Move 3: black at J11.")
  })
  test("tells the shown move when replaying", () => {
    expect(announce(makeState("J10 K11 J11", { viewLength: 2 }))).toBe(
      "Showing move 2 of 3: white at K11.",
    )
  })
  test("tells the winner", () => {
    expect(announce(makeState("A1 A2 B1 B2 C1 C2 D1 D2 E1"))).toBe(
      "Move 9: black at E1. Black wins.",
    )
  })
  test("tells the hint", () => {
    let state = makeState("J10")
    state = { ...state, hintFor: state.moveHistory, hint: { x: 10, y: 10 } }
    expect(announce(state)).toBe("Move 1: black at J10. Hint: K11.")
  })
})

describe("getSquareLabel", () => {
  test("describes a square for screen readers", () => {
    let state = makeState("A1 A2 B1 B2 C1 C2 D1 D2 E1")
    let view = getGameView(state)
    expect(getSquareLabel(state, view, { x: 18, y: 18 })).toBe("S19, empty")
    expect(getSquareLabel(state, view, { x: 0, y: 1 })).toBe(
      "A2, white, move 2",
    )
    expect(getSquareLabel(state, view, { x: 4, y: 0 })).toBe(
      "E1, black, move 9, last move, winning line",
    )
  })
})
