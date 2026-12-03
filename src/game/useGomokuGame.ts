import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { requestAiMove } from "../aiClient"
import { getTurn } from "../board"
import { exportGame, importGame } from "../exportImport"
import { useSystemDark } from "../lib/useSystemDark"
import { savePreferences, saveGame } from "../persistence"
import { Engine, GomokuConfig, Position, ScoreBar, Versus } from "../type"
import { pickRandom } from "../utils"
import { recallPlausible, rememberPlausible } from "./plausibleMemo"
import { AssistKind, createInitialState, GameState, Theme } from "./state"
import { getGameView, isHumanTurn } from "./view"

/**
 * The state of the game, what derives from it, and the actions that change
 * it. It also runs the AI, the hint, the saving, the theme and the keyboard
 * shortcuts.
 */
export function useGomokuGame(config: GomokuConfig, styleSheet: CSSStyleSheet) {
  let [state, setState] = useState(() =>
    createInitialState(config, location.search),
  )
  let view = getGameView(state)

  useSaveGame(state)
  useTheme(state, config, styleSheet)
  useAiPlayer(state, view, config, setState)
  useAssist(state, config, setState)

  /** Change the game, from the shown position when replaying */
  let setMoveHistory = (moveHistory: Position[]) => (state: GameState) => ({
    ...state,
    moveHistory,
    viewLength: null,
    importExportGame: exportGame(moveHistory),
    importError: "",
  })

  let play = (position: Position) => {
    setState((state) => {
      let { x, y } = position
      // When replaying, the game continues from the shown position
      let baseHistory = state.moveHistory.slice(
        0,
        state.viewLength ?? state.moveHistory.length,
      )
      if (!isHumanTurn(state.versus, getTurn(baseHistory))) {
        return state
      }
      if (baseHistory.some((move) => move.x === x && move.y === y)) {
        return state
      }
      return setMoveHistory([...baseHistory, { x, y }])(state)
    })
  }

  /** Whether leaving the game now would lose a game being played */
  let inProgress = state.moveHistory.length > 0 && !view.gameover && !view.draw

  let actions = {
    setVersus: (versus: Versus) => setState((state) => ({ ...state, versus })),
    setEngine: (engine: Engine) => setState((state) => ({ ...state, engine })),
    setSecondEngine: (secondEngine: "same" | Engine) =>
      setState((state) => ({ ...state, secondEngine })),
    /** Start a new game on a board of another size */
    setSize: (size: number) => {
      if (
        inProgress &&
        !confirm("Changing the board size starts a new game.")
      ) {
        return
      }
      setState((state) => ({ ...setMoveHistory([])(state), size }))
    },
    // Preferences are only saved when changed in the page: a URL parameter
    // only applies to the visit
    setTheme: (theme: Theme) => {
      savePreferences({ theme })
      setState((state) => ({ ...state, theme }))
    },
    setMoveNumbers: (moveNumbers: boolean) => {
      savePreferences({ moveNumbers })
      setState((state) => ({ ...state, moveNumbers }))
    },
    setScoreBar: (scoreBar: ScoreBar) => {
      savePreferences({ scoreBar })
      setState((state) => ({ ...state, scoreBar }))
    },
    play,
    /**
     * On touch screens, where squares are small and there is no hover
     * preview, a first tap shows the stone and a second tap plays it. Mouse
     * clicks and the keyboard play at once.
     */
    clickSquare: (position: Position, isTouch: boolean) => {
      let { pending } = view
      let isSecondTap = pending?.x === position.x && pending?.y === position.y
      if (isTouch && !isSecondTap) {
        if (view.isHumanTurn && view.shownBoard[position.y][position.x] === 0) {
          setState((state) => ({
            ...state,
            pending: {
              position,
              forHistory: state.moveHistory,
              forLength: view.shownLength,
            },
          }))
        }
        return
      }
      play(position)
    },
    undo: () => {
      if (state.moveHistory.length === 0) {
        return
      }
      setState((state) =>
        setMoveHistory(state.moveHistory.slice(0, -view.undoCount))(state),
      )
    },
    playAgain: () => setState(setMoveHistory([])),
    /** Start a new game, after asking if the current one is not over */
    newGame: () => {
      if (inProgress && !confirm("Abandon the current game?")) {
        return
      }
      setState(setMoveHistory([]))
    },
    /** Show the position after the given number of moves */
    showPosition: (length: number) => {
      setState((state) => ({
        ...state,
        // null follows the live game
        viewLength:
          length >= state.moveHistory.length ? null : Math.max(0, length),
      }))
    },
    /** Drop the moves after the shown position, to play on from it */
    continueFromHere: () =>
      setState((state) =>
        state.viewLength === null
          ? state
          : setMoveHistory(state.moveHistory.slice(0, state.viewLength))(state),
      ),
    /** Stop an AI vs AI game, by letting humans play both sides */
    stop: () => setState((state) => ({ ...state, versus: "humanHuman" })),
    /** Ask for a hint, a half hint or the plausible moves */
    requestAssist: (kind: AssistKind) =>
      setState((state) => ({
        ...state,
        assist: {
          kind,
          for: state.moveHistory,
          // the plausible moves computed earlier for this position, at once
          squares:
            kind === "plausible"
              ? recallPlausible(state.size, state.moveHistory)
              : null,
        },
        assistProgress: null,
      })),
    /** Stop computing the help asked for */
    cancelAssist: () =>
      setState((state) => ({ ...state, assist: null, assistProgress: null })),
    closeModal: () =>
      setState((state) => ({ ...state, modalClosedFor: state.moveHistory })),
    setImportText: (importExportGame: string) =>
      setState((state) => ({ ...state, importExportGame })),
    importText: () => {
      // Parse outside of the state updater: React may run the updater later,
      // out of reach of this try/catch.
      let moveHistory: Position[]
      try {
        moveHistory = importGame(state.importExportGame, state.size)
      } catch (e: any) {
        setState((state) => ({ ...state, importError: e.message }))
        return
      }
      setState((state) => ({
        ...state,
        moveHistory,
        viewLength: null,
        importError: "",
      }))
    },
  }

  useKeyboardShortcuts(actions, view.shownLength)

  return { state, view, actions }
}

export type GomokuGame = ReturnType<typeof useGomokuGame>

type SetState = React.Dispatch<React.SetStateAction<GameState>>

function useSaveGame(state: GameState) {
  useEffect(() => {
    let { size, versus, engine, secondEngine, moveHistory } = state
    saveGame({ size, versus, engine, secondEngine, moveHistory })
  }, [
    state.size,
    state.versus,
    state.engine,
    state.secondEngine,
    state.moveHistory,
  ])
}

/** The dark class, the player colors and the board size of the page */
function useTheme(
  state: GameState,
  config: GomokuConfig,
  styleSheet: CSSStyleSheet,
) {
  let systemDark = useSystemDark()
  let dark = state.theme === "system" ? systemDark : state.theme === "dark"
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
    // the browser bar on phones takes the background color of the page
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#181a1b" : "#ffffff")

    let [playerOneColor, playerTwoColor] = config.playerColors.split(":")
    let [playerOneHighlightColor, playerTwoHighlightColor] =
      config.highlightColors.split(":")

    styleSheet.deleteRule(0)
    styleSheet.insertRule(`
    html, html.dark {
      --first-color: #${playerOneColor || "000"};
      --first-highlight-color: #${playerOneHighlightColor || "0F0"};
      --second-color: #${playerTwoColor || "FFF"};
      --second-highlight-color: #${playerTwoHighlightColor || "0F0"};
    }
  `)
  }, [dark])

  useLayoutEffect(() => {
    document.documentElement.style.setProperty(
      "--board-size",
      String(state.size),
    )
  }, [state.size])
}

/**
 * The AI runs in a Web Worker so the page stays responsive. When the state
 * changes before it answers (undo, stop, new game...), the cleanup function
 * terminates the worker, interrupting the search. The result is also only
 * applied if the move history is still the one it was computed for.
 */
function useAiPlayer(
  state: GameState,
  view: ReturnType<typeof getGameView>,
  config: GomokuConfig,
  setState: SetState,
) {
  let { turn, gameover, draw } = view
  useEffect(() => {
    let isAiTurn = state.versus === "aiAi" || !isHumanTurn(state.versus, turn)
    if (!isAiTurn || gameover || draw) {
      return
    }

    let { engine } = state
    if (
      state.versus === "aiAi" &&
      turn === 2 &&
      state.secondEngine !== "same"
    ) {
      engine = state.secondEngine
    }

    let requestMoveHistory = state.moveHistory
    return requestAiMove(
      {
        engine,
        size: state.size,
        moveHistory: requestMoveHistory,
        maximumThinkingTime: +config.maximumThinkingTime,
        verbose: config.verbose,
        requestedAt: Date.now(),
      },
      ({ gameover, moveArray }) => {
        if (gameover || moveArray.length === 0) {
          return
        }
        let { x, y } = pickRandom(moveArray)
        setState((state) => {
          if (state.moveHistory !== requestMoveHistory) {
            return state // out of date
          }
          let moveHistory = [...state.moveHistory, { x, y }]
          return {
            ...state,
            moveHistory,
            importExportGame: exportGame(moveHistory),
          }
        })
      },
    )
  }, [
    state.versus,
    state.engine,
    state.secondEngine,
    state.size,
    state.moveHistory,
  ])
}

/**
 * The help asked for is computed for the move history it was asked for, and
 * dropped if the game changed, or other help was asked for, meanwhile
 */
function useAssist(state: GameState, config: GomokuConfig, setState: SetState) {
  let asked = state.assist
  let isWaiting =
    asked !== null && asked.for === state.moveHistory && asked.squares === null
  useEffect(() => {
    if (!asked || !isWaiting) {
      return
    }
    let { kind } = asked
    let { size } = state
    return requestAiMove(
      {
        engine: state.engine,
        size: state.size,
        moveHistory: asked.for,
        maximumThinkingTime: +config.maximumThinkingTime,
        verbose: config.verbose,
        requestedAt: Date.now(),
        task: kind === "hint" ? "move" : kind,
      },
      ({ moveArray }) => {
        if (kind === "plausible") {
          // valid for the position, even if the game moved on meanwhile
          rememberPlausible(size, asked.for, moveArray)
        }
        setState((state) => {
          if (state.assist !== asked) {
            return state // out of date
          }
          if (kind === "hint") {
            return moveArray.length === 0
              ? { ...state, assist: null }
              : {
                  ...state,
                  assist: { ...asked, squares: [pickRandom(moveArray)] },
                }
          }
          return {
            ...state,
            assist: { ...asked, squares: moveArray },
            assistProgress: null,
          }
        })
      },
      (assistProgress) =>
        setState((state) =>
          state.assist === asked ? { ...state, assistProgress } : state,
        ),
    )
  }, [asked, isWaiting])
}

/** Ctrl+Z to undo, [ and ] for the previous and next move */
function useKeyboardShortcuts(
  actions: { undo: () => void; showPosition: (length: number) => void },
  shownLength: number,
) {
  // The listener is added once; it calls the actions of the latest render.
  let latestRef = useRef({ actions, shownLength })
  latestRef.current = { actions, shownLength }
  useEffect(() => {
    let handleKeyDown = (event: KeyboardEvent) => {
      let target = event.target
      if (
        target instanceof Element &&
        target.closest("input, textarea, select")
      ) {
        return // leave text editing alone
      }
      let { actions, shownLength } = latestRef.current
      let ctrl = event.ctrlKey || event.metaKey
      // [ and ] are matched by character whatever the modifiers: on some
      // layouts, such as AZERTY, they are typed with AltGr (Ctrl+Alt)
      if (event.key === "[") {
        actions.showPosition(shownLength - 1)
      } else if (event.key === "]") {
        actions.showPosition(shownLength + 1)
      } else if (
        ctrl &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "z"
      ) {
        event.preventDefault()
        actions.undo()
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [])
}
