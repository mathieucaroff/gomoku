import { beforeEach, describe, expect, test } from "bun:test"
import { savePreferences, saveGame } from "../persistence"
import { installMemoryStorage } from "../testing"
import { GomokuConfig } from "../type"
import { createInitialState } from "./state"

let storage = installMemoryStorage()
beforeEach(() => storage.clear())

// the configuration main.ts gives when the URL has no parameter
const defaultConfig: GomokuConfig = {
  engine: "basicOne",
  versus: "humanAi",
  secondEngine: "same",
  size: 19,
  maximumThinkingTime: 2000,
  dark: undefined,
  verbose: false,
  moveNumbers: false,
  scoreBar: undefined,
  playerColors: "000:fff",
  highlightColors: "0f0:0f0",
  game: "",
}

const savedGame = {
  size: 15,
  versus: "aiHuman" as const,
  engine: "pvsOne" as const,
  secondEngine: "same" as const,
  moveHistory: [{ x: 7, y: 7 }],
}

describe("createInitialState", () => {
  test("starts an empty game with the configuration", () => {
    let state = createInitialState(defaultConfig, "")
    expect(state.moveHistory).toEqual([])
    expect(state.size).toBe(19)
    expect(state.versus).toBe("humanAi")
    expect(state.theme).toBe("system")
    expect(state.moveNumbers).toBe(false)
    expect(state.scoreBar).toBe("always")
    expect(state.viewLength).toBeNull()
  })

  test("resumes the saved game", () => {
    saveGame(savedGame)
    let state = createInitialState(defaultConfig, "")
    expect(state.moveHistory).toEqual([{ x: 7, y: 7 }])
    expect(state.size).toBe(15)
    expect(state.versus).toBe("aiHuman")
    expect(state.engine).toBe("pvsOne")
    expect(state.importExportGame).toBe("H8 ")
  })

  test("lets the URL parameters override the saved values", () => {
    saveGame(savedGame)
    let config = { ...defaultConfig, versus: "humanHuman" as const }
    let state = createInitialState(config, "?versus=humanHuman")
    expect(state.versus).toBe("humanHuman")
    expect(state.engine).toBe("pvsOne") // not in the URL: saved value
    expect(state.moveHistory).toEqual([{ x: 7, y: 7 }])
  })

  test("replaces the saved game with a game from the URL", () => {
    saveGame(savedGame)
    let config = { ...defaultConfig, game: "J10_K11" }
    let state = createInitialState(config, "?game=J10_K11")
    expect(state.moveHistory).toEqual([
      { x: 9, y: 9 },
      { x: 10, y: 10 },
    ])
    expect(state.size).toBe(19)
    expect(state.versus).toBe("humanAi")
  })

  test("does not resume a saved game on a board of another size", () => {
    saveGame(savedGame)
    let config = { ...defaultConfig, size: 19 }
    let state = createInitialState(config, "?size=19")
    expect(state.moveHistory).toEqual([])
    expect(state.size).toBe(19)
  })

  test("reports an invalid game of the URL without crashing", () => {
    let config = { ...defaultConfig, game: "A1_A1" }
    let state = createInitialState(config, "?game=A1_A1")
    expect(state.moveHistory).toEqual([])
    expect(state.importError).toContain("occupied square")
    expect(state.importExportGame).toBe("A1_A1")
  })

  test("uses the saved preferences, unless the URL gives them", () => {
    savePreferences({ theme: "dark", moveNumbers: true })
    let state = createInitialState(defaultConfig, "")
    expect(state.theme).toBe("dark")
    expect(state.moveNumbers).toBe(true)

    let config = { ...defaultConfig, dark: 0, moveNumbers: 0 }
    state = createInitialState(config, "?dark=0&moveNumbers=0")
    expect(state.theme).toBe("light")
    expect(state.moveNumbers).toBe(false)
  })

  test("uses the saved score bar mode, unless the URL gives one", () => {
    savePreferences({ scoreBar: "smart" })
    expect(createInitialState(defaultConfig, "").scoreBar).toBe("smart")
    let config = { ...defaultConfig, scoreBar: "hidden" as const }
    expect(createInitialState(config, "?scoreBar=hidden").scoreBar).toBe(
      "hidden",
    )
  })
})
