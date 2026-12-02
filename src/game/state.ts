import { parseBoardSize } from "../board"
import { exportGame, importGame } from "../exportImport"
import { loadPreferences, loadSavedGame } from "../persistence"
import { Engine, GomokuConfig, Position, ScoreBar, Versus } from "../type"

export type Theme = "system" | "light" | "dark"

/**
 * The help of the Hint button, the move of the chosen engine; of the Half
 * hint button, the two best moves of Master; of the Plausible button, the
 * moves after which Master finds no win
 */
export type AssistKind = "hint" | "halfHint" | "plausible"

interface Assist {
  kind: AssistKind
  /** the move history it was asked for */
  for: Position[]
  /** the squares it shows, once computed */
  squares: Position[] | null
}

export interface GameState {
  theme: Theme
  engine: Engine
  secondEngine: "same" | Engine
  versus: Versus
  size: number
  moveNumbers: boolean
  scoreBar: ScoreBar
  moveHistory: Position[]
  /** The number of moves shown when replaying; null follows the game */
  viewLength: number | null
  /** The help asked for with the Hint, Half hint or Plausible button */
  assist: Assist | null
  /** How far the computation of the help is, when it reports it */
  assistProgress: {
    /** checking every move, then verifying the weakest plausible ones */
    phase: "checking" | "verifying"
    done: number
    total: number
  } | null
  /** The move history for which the game-over modal was closed */
  modalClosedFor: Position[] | null
  /**
   * On touch screens, the square tapped once, which a second tap plays, and
   * the move history and shown length it was tapped for
   */
  pending: {
    position: Position
    forHistory: Position[]
    forLength: number
  } | null
  /** The text of the import / export box */
  importExportGame: string
  importError: string
}

/**
 * The state when the page opens: the game saved in localStorage is resumed,
 * unless the URL gives a game. The other URL parameters take precedence over
 * the saved game and preferences.
 *
 * @param search the query string of the page, such as location.search
 */
export function createInitialState(
  config: GomokuConfig,
  search: string,
): GameState {
  let urlParameters = new URLSearchParams(search)
  let fromUrl = (key: string) => urlParameters.has(key)
  let saved = fromUrl("game") ? null : loadSavedGame()
  let preferences = loadPreferences()
  if (saved && fromUrl("size") && parseBoardSize(config.size) !== saved.size) {
    saved = null // the saved game does not fit the board asked for
  }
  let resume = <T>(key: string, configValue: T, savedValue: T | undefined) =>
    saved && !fromUrl(key) ? (savedValue as T) : configValue

  let size = saved?.size ?? parseBoardSize(config.size)
  let moveHistory: Position[] = saved?.moveHistory ?? []
  let importError = ""
  if (!saved) {
    try {
      moveHistory = importGame(config.game, size)
    } catch (e: any) {
      importError = e.message
    }
  }
  return {
    // Without a dark URL parameter, use the saved theme or follow the system
    theme:
      config.dark === undefined
        ? (preferences.theme ?? "system")
        : !!+config.dark
          ? "dark"
          : "light",
    engine: resume("engine", config.engine, saved?.engine),
    secondEngine: resume(
      "secondEngine",
      config.secondEngine,
      saved?.secondEngine,
    ),
    versus: resume("versus", config.versus, saved?.versus),
    size,
    moveNumbers: fromUrl("moveNumbers")
      ? !!+config.moveNumbers
      : (preferences.moveNumbers ?? false),
    scoreBar: config.scoreBar ?? preferences.scoreBar ?? "always",
    moveHistory,
    viewLength: null,
    assist: null,
    assistProgress: null,
    modalClosedFor: null,
    pending: null,
    importExportGame: importError ? config.game : exportGame(moveHistory),
    importError,
  }
}
