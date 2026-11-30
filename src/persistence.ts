import { exportGame, importGame } from "./exportImport"
import {
  Engine,
  ENGINE_ARRAY,
  Position,
  SCORE_BAR_ARRAY,
  ScoreBar,
  Versus,
  VERSUS_ARRAY,
} from "./type"

const STORAGE_KEY = "gomoku.game"

export interface SavedGame {
  size: number
  versus: Versus
  engine: Engine
  secondEngine: "same" | Engine
  moveHistory: Position[]
}

/** The game saved in localStorage, or null if there is none or it is invalid */
export function loadSavedGame(): SavedGame | null {
  try {
    let text = localStorage.getItem(STORAGE_KEY)
    if (text === null) {
      return null
    }
    let saved = JSON.parse(text)
    let { size, versus, engine, secondEngine, game } = saved
    if (
      typeof size !== "number" ||
      !VERSUS_ARRAY.includes(versus) ||
      !ENGINE_ARRAY.includes(engine) ||
      (secondEngine !== "same" && !ENGINE_ARRAY.includes(secondEngine)) ||
      typeof game !== "string"
    ) {
      return null
    }
    return {
      size,
      versus,
      engine,
      secondEngine,
      moveHistory: importGame(game, size),
    }
  } catch {
    // unavailable storage, invalid JSON or invalid game
    return null
  }
}

export function saveGame(savedGame: SavedGame) {
  let { moveHistory, ...rest } = savedGame
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...rest, game: exportGame(moveHistory) }),
    )
  } catch {
    // storage unavailable or full: the game is just not saved
  }
}

const PREFERENCES_KEY = "gomoku.preferences"

export interface Preferences {
  theme: "system" | "light" | "dark"
  moveNumbers: boolean
  scoreBar: ScoreBar
}

/** The saved preferences, each one only if it is valid */
export function loadPreferences(): Partial<Preferences> {
  try {
    let saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "{}")
    let preferences: Partial<Preferences> = {}
    if (["system", "light", "dark"].includes(saved.theme)) {
      preferences.theme = saved.theme
    }
    if (typeof saved.moveNumbers === "boolean") {
      preferences.moveNumbers = saved.moveNumbers
    }
    if (SCORE_BAR_ARRAY.includes(saved.scoreBar)) {
      preferences.scoreBar = saved.scoreBar
    }
    return preferences
  } catch {
    return {}
  }
}

/** Save the given preferences, keeping the other saved ones */
export function savePreferences(preferences: Partial<Preferences>) {
  try {
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ ...loadPreferences(), ...preferences }),
    )
  } catch {
    // storage unavailable or full: the preferences are just not saved
  }
}
