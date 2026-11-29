import { exportGame, importGame } from "./exportImport"
import { Engine, Position, Versus } from "./type"

const STORAGE_KEY = "gomoku.game"

export interface SavedGame {
  size: number
  versus: Versus
  engine: Engine
  secondEngine: "same" | Engine
  moveHistory: Position[]
}

const versusArray: Versus[] = ["humanAi", "aiHuman", "humanHuman", "aiAi"]
const engineArray: Engine[] = [
  "basicOne",
  "basicTwo",
  "pvsOne",
  "pvsTwo",
  "defensiveOne",
]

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
      !versusArray.includes(versus) ||
      !engineArray.includes(engine) ||
      (secondEngine !== "same" && !engineArray.includes(secondEngine)) ||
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
