import { beforeEach, describe, expect, test } from "bun:test"
import {
  loadPreferences,
  loadSavedGame,
  savePreferences,
  saveGame,
} from "./persistence"
import { installMemoryStorage } from "./testing"

let storage = installMemoryStorage()
beforeEach(() => storage.clear())

describe("saved game", () => {
  let game = {
    size: 15,
    versus: "aiHuman" as const,
    engine: "pvsOne" as const,
    secondEngine: "same" as const,
    moveHistory: [
      { x: 7, y: 7 },
      { x: 8, y: 8 },
    ],
  }

  test("is read back as saved", () => {
    saveGame(game)
    expect(loadSavedGame()).toEqual(game)
  })
  test("is null when there is none", () => {
    expect(loadSavedGame()).toBeNull()
  })
  test("is null when the storage holds invalid JSON", () => {
    storage.set("gomoku.game", "{not json")
    expect(loadSavedGame()).toBeNull()
  })
  test("is null when a value is invalid", () => {
    saveGame(game)
    let saved = JSON.parse(storage.get("gomoku.game")!)
    for (let invalid of [
      { engine: "foo" },
      { versus: "bar" },
      { secondEngine: "baz" },
      { size: "15" },
      { game: "Z99" },
    ]) {
      storage.set("gomoku.game", JSON.stringify({ ...saved, ...invalid }))
      expect(loadSavedGame()).toBeNull()
    }
  })
})

describe("preferences", () => {
  test("are empty when none are saved", () => {
    expect(loadPreferences()).toEqual({})
  })
  test("are saved one at a time, keeping the others", () => {
    savePreferences({ theme: "dark" })
    savePreferences({ moveNumbers: true })
    savePreferences({ scoreBar: "smart" })
    expect(loadPreferences()).toEqual({
      theme: "dark",
      moveNumbers: true,
      scoreBar: "smart",
    })
  })
  test("ignore invalid values", () => {
    storage.set(
      "gomoku.preferences",
      JSON.stringify({ theme: "pink", moveNumbers: "yes", scoreBar: "x" }),
    )
    expect(loadPreferences()).toEqual({})
  })
})
