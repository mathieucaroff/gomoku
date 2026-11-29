import {
  KeyboardEvent,
  default as React,
  useEffect,
  useRef,
  useState,
} from "react"
import { Cross } from "./components/Cross/Cross"
import { Modal } from "./components/Modal/Modal"
import { UrlExportButton } from "./components/UrlExportButton/UrlExportButton"
import { requestAiMove } from "./aiClient"
import {
  BOARD_SIZE_OPTIONS,
  findWinningLines,
  getBoard,
  getTurn,
  isDraw,
  parseBoardSize,
} from "./board"
import { evaluate } from "./core/evaluate"
import { HorizontalScoreBar } from "./components/HorizontalScoreBar/HorizontalScoreBar"
import { exportGame, importGame } from "./exportImport"
import { Engine, GomokuConfig, Position, Turn, Versus } from "./type"
import {
  loadPreferences,
  loadSavedGame,
  savePreferences,
  saveGame,
} from "./persistence"
import { pairs, pickRandom, positionToString, STONE_NAME } from "./utils"
import { useSystemDark } from "./lib/useSystemDark"

type Theme = "system" | "light" | "dark"

export function Game(prop: {
  config: GomokuConfig
  styleSheet: CSSStyleSheet
}) {
  let { config, styleSheet } = prop
  /** /\ state /\ */
  let [state, setState] = useState(() => {
    // Resume the game saved in localStorage, unless the URL gives a game. The
    // other URL parameters take precedence over the saved values.
    let urlParameters = new URLSearchParams(location.search)
    let fromUrl = (key: string) => urlParameters.has(key)
    let saved = fromUrl("game") ? null : loadSavedGame()
    // URL parameters take precedence over the saved preferences too
    let preferences = loadPreferences()
    if (
      saved &&
      fromUrl("size") &&
      parseBoardSize(config.size) !== saved.size
    ) {
      saved = null // the saved game does not fit the board asked for
    }
    let resume = <T,>(
      key: string,
      configValue: T,
      savedValue: T | undefined,
    ) => (saved && !fromUrl(key) ? (savedValue as T) : configValue)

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
      // Without a dark URL parameter, follow the system theme
      theme: (config.dark === undefined
        ? (preferences.theme ?? "system")
        : !!+config.dark
          ? "dark"
          : "light") as Theme,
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
      moveHistory,
      // The number of moves shown when replaying; null follows the game
      viewLength: null as number | null,
      // The move history for which a hint was asked, and the hint once known
      hintFor: null as Position[] | null,
      // The move history for which the game-over modal was closed
      modalClosedFor: null as Position[] | null,
      // On touch screens, the square tapped once, which a second tap plays,
      // and the move history and shown length it was tapped for
      pending: null as {
        position: Position
        forHistory: Position[]
        forLength: number
      } | null,
      hint: null as Position | null,
      importExportGame: importError ? config.game : exportGame(moveHistory),
      importError,
    }
  })
  /** \/ state \/ */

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

  const stop = () => {
    setState((state) => ({
      ...state,
      versus: "humanHuman",
    }))
  }

  /** /\ css dark theme management /\ */
  let systemDark = useSystemDark()
  let dark = state.theme === "system" ? systemDark : state.theme === "dark"
  React.useLayoutEffect(() => {
    if (dark) {
      document.documentElement.classList.add("dark")
    } else {
      document.documentElement.classList.remove("dark")
    }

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
  /** \/ css dark theme management \/ */

  React.useLayoutEffect(() => {
    document.documentElement.style.setProperty(
      "--board-size",
      String(state.size),
    )
  }, [state.size])

  /** /\ reusable variables /\ */
  // board, turn and gameover describe the live game, which the AI plays
  let board = getBoard(state.moveHistory, state.size)
  let turn = getTurn(state.moveHistory)

  // The position shown on the board, which is an earlier one when replaying
  let shownLength = Math.min(
    state.viewLength ?? Infinity,
    state.moveHistory.length,
  )
  let isReplaying = shownLength < state.moveHistory.length
  let shownHistory = state.moveHistory.slice(0, shownLength)
  let shownBoard = getBoard(shownHistory, state.size)
  let shownTurn = getTurn(shownHistory)
  let shownWinningLines = findWinningLines(shownBoard)
  // moveNumberGrid[y][x] is the 1-based number of the move played at (x, y)
  let moveNumberGrid = shownBoard.map((row) => row.map(() => 0))
  shownHistory.forEach(({ x, y }, k) => {
    moveNumberGrid[y][x] = k + 1
  })
  let winningGrid = shownBoard.map((row) => row.map(() => false))
  shownWinningLines.forEach(({ x, y }) => {
    winningGrid[y][x] = true
  })
  let moveCount = Math.ceil(state.moveHistory.length / 2)
  // Against the AI, undo goes back to the previous position where it is the
  // human's turn: 1 move back while the AI is thinking or after the human
  // won, 2 moves back otherwise.
  let undoCount = 1
  if (state.versus === "humanAi" || state.versus === "aiHuman") {
    let humanParity = state.versus === "humanAi" ? 0 : 1
    if ((state.moveHistory.length - 1) % 2 !== humanParity) {
      undoCount = 2
    }
  }

  // The evaluation of the shown position, from -1 (second player winning)
  // to 1 (first player winning)
  let score = evaluate(shownBoard, shownTurn)

  let gameover = findWinningLines(board).length > 0
  // nobody can complete a line of five any more
  let draw = !gameover && isDraw(board)
  let disableBoardCrosses = shownWinningLines.length > 0
  let lastPlay: Partial<Position> = shownHistory[shownLength - 1] ?? {}
  // Whether the human can play in the shown position
  let isHumanTurn =
    state.versus === "humanHuman" ||
    (state.versus === "humanAi" && shownTurn === 1) ||
    (state.versus === "aiHuman" && shownTurn === 2)
  /** \/ reusable variables \/ */

  /** /\ text /\ */
  let maybeTheAiIsThinking =
    (state.versus === "humanAi" && turn === 1) ||
    (state.versus === "aiHuman" && turn === 2) ||
    state.versus === "humanHuman" ||
    gameover
      ? ""
      : ", the AI is thinking..."
  /** \/ text \/ */

  /** /\ elements /\ */
  let gameStatus = gameover ? (
    <>
      Game Over, player {<Cross value={(3 - turn) as Turn} textual />} won in{" "}
      {Math.ceil(state.moveHistory.length / 2)} moves.
    </>
  ) : draw ? (
    <>Equality was reached after {moveCount} moves.</>
  ) : (
    <>
      It is <Cross value={turn} textual />
      's turn{maybeTheAiIsThinking}
    </>
  )

  let horizontalHeader = (
    <tr>
      <th></th>
      {board.map((_, k) => (
        <th key={k}>{(k + 10).toString(36).toUpperCase()}</th>
      ))}
      <th></th>
    </tr>
  )

  let historyColgroup = (
    <colgroup>
      <col span={1} style={{ width: "14%" }} />
      <col span={1} style={{ width: "43%" }} />
      <col span={1} style={{ width: "43%" }} />
    </colgroup>
  )

  // A move of the history: clicking it shows the position after that move
  let renderHistoryMove = (move: Position, index: number) => (
    <td
      className={
        isReplaying && shownLength === index + 1 ? "history-shown" : ""
      }
    >
      <button
        className="history-move"
        title="Show the position after this move"
        onClick={() => showPosition(index + 1)}
      >
        <Cross value={((index % 2) + 1) as Turn} textual />{" "}
        {positionToString(move)}
      </button>
    </td>
  )
  /** \/ elements \/ */

  /** /\ play useEffect /\ */
  // The AI runs in a Web Worker so the page stays responsive. When the state
  // changes before it answers (undo, stop, new game...), the cleanup function
  // terminates the worker, interrupting the search. The result is also only
  // applied if the move history is still the one it was computed for.
  useEffect(() => {
    let isAiTurn =
      state.versus === "aiAi" ||
      (state.versus === "humanAi" && turn === 2) ||
      (state.versus === "aiHuman" && turn === 1)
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
  /** \/ play useEffect \/ */

  /** /\ hint useEffect /\ */
  // A hint is computed for the move history it was asked for, and is only
  // shown while the game is still in that position.
  let hintIsCurrent = state.hintFor === state.moveHistory && !isReplaying
  let hintIsPending = hintIsCurrent && state.hint === null
  useEffect(() => {
    if (state.hintFor !== state.moveHistory) {
      return
    }
    let requestMoveHistory = state.moveHistory
    return requestAiMove(
      {
        engine: state.engine,
        size: state.size,
        moveHistory: requestMoveHistory,
        maximumThinkingTime: +config.maximumThinkingTime,
        verbose: config.verbose,
      },
      ({ moveArray }) => {
        setState((state) => {
          if (state.hintFor !== requestMoveHistory) {
            return state // out of date
          }
          if (moveArray.length === 0) {
            return { ...state, hintFor: null }
          }
          return { ...state, hint: pickRandom(moveArray) }
        })
      },
    )
  }, [state.hintFor, state.moveHistory])
  /** \/ hint useEffect \/ */

  /** /\ auto scroll history */
  let historyBodyRef = useRef<HTMLTableElement>(null)
  let lastHistoryHalfLengthRef = useRef(state.moveHistory.length)
  useEffect(() => {
    let halfLength = Math.floor((state.moveHistory.length + 1) / 2)
    if (halfLength > lastHistoryHalfLengthRef.current) {
      historyBodyRef.current?.scrollTo(0, historyBodyRef.current.scrollHeight)
    }
    lastHistoryHalfLengthRef.current = halfLength
  }, [state.moveHistory.length])
  /** \/ auto scroll history */

  /** /\ handlers /\ */
  let handleEngineChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setState((state) => ({ ...state, engine: event.target.value as Engine }))
  }
  let handleSecondEngineChange = (
    event: React.ChangeEvent<HTMLSelectElement>,
  ) => {
    setState((state) => ({
      ...state,
      secondEngine: event.target.value as Engine,
    }))
  }
  let engineOptionArray: Record<Engine, string> = {
    defensiveOne: "Defensive one (easy)",
    basicOne: "One (normal)",
    pvsOne: "PVS-one (normal-hard)",
    basicTwo: "Two (very hard)",
    pvsTwo: "PVS-two (very very hard)",
  }

  let handleVersusChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setState((state) => ({ ...state, versus: event.target.value as Versus }))
  }
  let versusOptionArray: Record<Versus, string> = {
    humanAi: "Human vs AI",
    aiHuman: "AI vs Human",
    humanHuman: "Human vs Human",
    aiAi: "AI vs AI",
  }

  let handleSizeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    let size = +event.target.value
    let inProgress = state.moveHistory.length > 0 && !gameover && !draw
    if (inProgress && !confirm("Changing the board size starts a new game.")) {
      return
    }
    setState((state) => ({
      ...state,
      size,
      moveHistory: [],
      viewLength: null,
      importExportGame: exportGame([]),
      importError: "",
    }))
  }
  // A size set from the URL may not be one of the options
  let sizeOptionArray = BOARD_SIZE_OPTIONS.includes(state.size)
    ? BOARD_SIZE_OPTIONS
    : [...BOARD_SIZE_OPTIONS, state.size].sort((a, b) => a - b)

  let handleThemeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    let theme = event.target.value as Theme
    // Preferences are only saved when changed here: a URL parameter only
    // applies to the visit
    savePreferences({ theme })
    setState((state) => ({ ...state, theme }))
  }

  let handleKeyDown =
    (position: Position) => (event: KeyboardEvent<HTMLButtonElement>) => {
      let { x, y } = position
      let dx = 0
      let dy = 0
      if (event.code === "ArrowLeft") {
        dx = -1
      } else if (event.code === "ArrowRight") {
        dx = 1
      } else if (event.code === "ArrowUp") {
        dy = -1
      } else if (event.code === "ArrowDown") {
        dy = 1
      } else {
        return
      }

      event.preventDefault()

      document
        .querySelector<HTMLButtonElement>(
          `.board tr:nth-of-type(${y + 1 + dy}) td:nth-of-type(${
            x + 1 + dx
          }) button`,
        )
        ?.focus?.()
    }

  let handleUndo = () => {
    if (state.moveHistory.length === 0) {
      return
    }
    setState((state) => {
      let moveHistory = state.moveHistory.slice(0, -undoCount)
      return {
        ...state,
        moveHistory,
        viewLength: null,
        importExportGame: exportGame(moveHistory),
      }
    })
  }
  let showPosition = (length: number) => {
    setState((state) => ({
      ...state,
      // null follows the live game
      viewLength:
        length >= state.moveHistory.length ? null : Math.max(0, length),
    }))
  }
  let handlePlayAgain = () => {
    setState((state) => ({
      ...state,
      moveHistory: [],
      viewLength: null,
      importExportGame: exportGame([]),
      importError: "",
    }))
  }
  let handlePlay = (position: Position) => () => {
    setState((state) => {
      let { x, y } = position
      // When replaying, the game continues from the shown position
      let baseHistory = state.moveHistory.slice(
        0,
        state.viewLength ?? state.moveHistory.length,
      )
      let turn = getTurn(baseHistory)
      let validVersus =
        state.versus === "humanHuman" ||
        (state.versus === "humanAi" && turn === 1) ||
        (state.versus === "aiHuman" && turn === 2)
      if (!validVersus) {
        return state
      }
      if (baseHistory.some((move) => move.x === x && move.y === y)) {
        return state
      }
      let moveHistory = [...baseHistory, { x, y }]
      return {
        ...state,
        moveHistory,
        viewLength: null,
        importExportGame: exportGame(moveHistory),
        importError: "",
      }
    })
  }
  /** \/ handlers \/ */

  // On touch screens, where squares are small and there is no hover
  // preview, a first tap shows the stone and a second tap plays it.
  // Mouse clicks and the keyboard play at once.
  let pending =
    state.pending &&
    state.pending.forHistory === state.moveHistory &&
    state.pending.forLength === shownLength
      ? state.pending.position
      : null
  let lastPointerTypeRef = useRef("mouse")
  let handleBoardClick =
    (position: Position) => (event: React.MouseEvent<HTMLButtonElement>) => {
      // event.detail is 0 for a click from the keyboard
      let pointerType =
        (event.nativeEvent as PointerEvent).pointerType ||
        lastPointerTypeRef.current
      let isTouch = event.detail !== 0 && ["touch", "pen"].includes(pointerType)
      let isSecondTap = pending?.x === position.x && pending?.y === position.y
      if (isTouch && !isSecondTap) {
        if (isHumanTurn && shownBoard[position.y][position.x] === 0) {
          setState((state) => ({
            ...state,
            pending: {
              position,
              forHistory: state.moveHistory,
              forLength: shownLength,
            },
          }))
        }
        return
      }
      handlePlay(position)()
    }

  /** /\ keyboard shortcuts /\ */
  // The listener is added once; it calls the handlers of the latest render.
  let shortcutRef = useRef({ handleUndo, showPosition, shownLength })
  shortcutRef.current = { handleUndo, showPosition, shownLength }
  useEffect(() => {
    let handleKeyDown = (event: globalThis.KeyboardEvent) => {
      let target = event.target
      if (
        target instanceof Element &&
        target.closest("input, textarea, select")
      ) {
        return // leave text editing alone
      }
      let { handleUndo, showPosition, shownLength } = shortcutRef.current
      let ctrl = event.ctrlKey || event.metaKey
      // [ and ] are matched by character whatever the modifiers: on some
      // layouts, such as AZERTY, they are typed with AltGr (Ctrl+Alt)
      if (event.key === "[") {
        showPosition(shownLength - 1)
      } else if (event.key === "]") {
        showPosition(shownLength + 1)
      } else if (
        ctrl &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "z"
      ) {
        event.preventDefault()
        handleUndo()
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [])
  /** \/ keyboard shortcuts \/ */

  /** /\ screen reader announcement /\ */
  // Read by screen readers whenever it changes: the last move shown, the end
  // of the game and the hint
  let announcement = ""
  if (shownLength > 0) {
    let lastColor = ((shownLength - 1) % 2) + 1
    let where = positionToString(shownHistory[shownLength - 1])
    announcement = isReplaying
      ? `Showing move ${shownLength} of ${state.moveHistory.length}: ${STONE_NAME[lastColor]} at ${where}.`
      : `Move ${shownLength}: ${STONE_NAME[lastColor]} at ${where}.`
    if (shownWinningLines.length > 0) {
      let winner = STONE_NAME[lastColor]
      announcement += ` ${winner[0].toUpperCase()}${winner.slice(1)} wins.`
    } else if (draw && !isReplaying) {
      announcement += " Draw, nobody can win any more."
    }
  }
  if (hintIsCurrent && state.hint) {
    announcement += ` Hint: ${positionToString(state.hint)}.`
  }
  /** \/ screen reader announcement \/ */

  return (
    <div className="field layout">
      <div className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </div>
      <div className="general-info">
        <div className="info">
          <a className="no-link-decoration" href="/">
            <h1>Gomoku</h1>
          </a>
          <p style={{ maxWidth: "300px" }}>
            Fill a row, a column or a diagonal with five consecutive stones of
            your color to win.
          </p>
          <div>
            Game mode:{" "}
            <select onChange={handleVersusChange} value={state.versus}>
              {Object.entries(versusOptionArray).map(([value, text]) => (
                <option {...{ value, key: value }}>{text}</option>
              ))}
            </select>
          </div>
          <div>
            Engine:{" "}
            <select onChange={handleEngineChange} value={state.engine}>
              {Object.entries(engineOptionArray).map(([value, text]) => (
                <option {...{ value, key: value }}>{text}</option>
              ))}
            </select>
          </div>
          <div>
            Second Engine:{" "}
            <select
              onChange={handleSecondEngineChange}
              value={state.secondEngine}
            >
              <option value="same">
                Same (
                {engineOptionArray[state.engine].replace(/ ?\([^()]*\)/, "")})
              </option>
              {Object.entries(engineOptionArray).map(([value, text]) => (
                <option {...{ value, key: value }}>{text}</option>
              ))}
            </select>
          </div>
          <div>
            Board size:{" "}
            <select onChange={handleSizeChange} value={state.size}>
              {sizeOptionArray.map((size) => (
                <option key={size} value={size}>
                  {size}x{size}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>
              <input
                type="checkbox"
                checked={state.moveNumbers}
                onChange={(event) => {
                  let moveNumbers = event.target.checked
                  savePreferences({ moveNumbers })
                  setState((state) => ({ ...state, moveNumbers }))
                }}
              />{" "}
              Move numbers
            </label>
          </div>
          <div>
            Theme:{" "}
            <select onChange={handleThemeChange} value={state.theme}>
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div>
            <UrlExportButton
              propertyNameArray={[
                "versus",
                "engine",
                "secondEngine",
                "size",
                "dark",
                "moveNumbers",
              ]}
              targetObject={{
                ...state,
                // undefined removes the parameter, to follow the system theme
                dark:
                  state.theme === "system" ? undefined : state.theme === "dark",
              }}
              text="Export config to URL"
            />
          </div>
          <div>
            <button
              disabled={state.moveHistory.length === 0}
              title={`Undo ${undoCount} move${undoCount > 1 ? "s" : ""} (Ctrl+Z)`}
              onClick={handleUndo}
            >
              Undo last move
            </button>
          </div>
          <div>
            <button
              disabled={
                !isHumanTurn || gameover || draw || isReplaying || hintIsCurrent
              }
              title="Show the move the engine would play"
              onClick={() => {
                setState((state) => ({
                  ...state,
                  hintFor: state.moveHistory,
                  hint: null,
                }))
              }}
            >
              {hintIsPending ? "Thinking..." : "Hint"}
            </button>
          </div>
          <div>
            <button
              disabled={state.versus !== "aiAi"}
              title="Interrupt the AI-AI game"
              onClick={stop}
            >
              Stop
            </button>
          </div>
          {(gameover || draw) &&
            !isReplaying &&
            state.modalClosedFor !== state.moveHistory && (
              <Modal
                className="game-status-modal"
                onClose={() =>
                  setState((state) => ({
                    ...state,
                    modalClosedFor: state.moveHistory,
                  }))
                }
              >
                {!gameover ? (
                  <>Equality was reached after {moveCount} moves</>
                ) : state.versus === "humanHuman" ? (
                  <>
                    Player {<Cross value={(3 - turn) as Turn} textual />} won in{" "}
                    {moveCount} moves
                  </>
                ) : state.versus === "aiAi" ? (
                  <>
                    AI {<Cross value={(3 - turn) as Turn} textual />} won in{" "}
                    {moveCount} moves
                  </>
                ) : (state.versus === "humanAi") === (turn === 2) ? (
                  <>
                    Victory!
                    <br />
                    You won after {moveCount} moves
                  </>
                ) : (
                  <>
                    Defeat!
                    <br />
                    You lost after {moveCount} moves
                  </>
                )}
              </Modal>
            )}
          <p>
            {gameStatus}{" "}
            {gameover || draw ? (
              <button onClick={handlePlayAgain}>Play again</button>
            ) : null}
          </p>
          <p style={{ color: "red" }}>{state.importError}</p>
          <p className="touch-help">
            Tap a square to see your stone there, tap it again to play.
          </p>
          <p className="shortcuts">
            Keyboard: <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, <kbd>[</kbd>{" "}
            <kbd>]</kbd> previous / next move, arrow keys to move on the board,{" "}
            <kbd>Escape</kbd> to close the end of game message
          </p>
        </div>
        <div className="field">
          <div className="importExport">
            <div>
              <textarea
                cols={7}
                value={state.importExportGame}
                onChange={(event) => {
                  setState((state) => ({
                    ...state,
                    importExportGame: event.target.value,
                  }))
                }}
              />
            </div>
            <div>
              <button
                onClick={() => {
                  // Parse outside of the state updater: React may run the
                  // updater later, out of reach of this try/catch.
                  let moveHistory: Position[]
                  try {
                    moveHistory = importGame(state.importExportGame, state.size)
                  } catch (e: any) {
                    setState((state) => ({
                      ...state,
                      importError: e.message,
                    }))
                    return
                  }
                  setState((state) => ({
                    ...state,
                    moveHistory,
                    viewLength: null,
                    importError: "",
                  }))
                }}
                disabled={
                  state.importExportGame === exportGame(state.moveHistory)
                }
              >
                Import game
              </button>
            </div>
            <div>
              <UrlExportButton
                // The size is needed to read the game back on the same board
                propertyNameArray={["game", "size"]}
                targetObject={{ game: state.moveHistory, size: state.size }}
                text="Export to URL"
                transform={{
                  game: (moveHistory) =>
                    exportGame(moveHistory)
                      .replace(/ /g, "_")
                      .replace(/\n/g, "+"),
                }}
              />
            </div>
          </div>
          <div className="historyContainer">
            <div className="replay">
              <button
                title="First position"
                disabled={shownLength === 0}
                onClick={() => showPosition(0)}
              >
                ⏮
              </button>
              <button
                title="Previous move ([)"
                disabled={shownLength === 0}
                onClick={() => showPosition(shownLength - 1)}
              >
                ◀
              </button>
              <button
                title="Next move (])"
                disabled={!isReplaying}
                onClick={() => showPosition(shownLength + 1)}
              >
                ▶
              </button>
              <button
                title="Current position"
                disabled={!isReplaying}
                onClick={() => showPosition(Infinity)}
              >
                ⏭
              </button>{" "}
              {isReplaying && (
                <span>
                  move {shownLength} of {state.moveHistory.length}
                </span>
              )}
            </div>
            <table className="history history-header">
              {historyColgroup}
              <thead>
                <tr>
                  <th>n°</th>
                  <th colSpan={2}>move</th>
                </tr>
              </thead>
            </table>
            <table className="history history-body" ref={historyBodyRef}>
              {historyColgroup}
              <tbody>
                {pairs(state.moveHistory).map(([a, b], k) => (
                  <tr key={k}>
                    <td>{k + 1}</td>
                    {renderHistoryMove(a, 2 * k)}
                    {b ? renderHistoryMove(b, 2 * k + 1) : <td />}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <table
        className={`board board--turn-${shownTurn}`}
        aria-label="Board"
        onPointerDown={(event) => {
          lastPointerTypeRef.current = event.pointerType
        }}
      >
        <thead>
          <tr>
            <td colSpan={state.size + 2} style={{ padding: "0" }}>
              <HorizontalScoreBar score={score} />
            </td>
          </tr>
          {horizontalHeader}
        </thead>
        <tbody>
          {shownBoard.map((row, y) => (
            <tr key={y}>
              <th>{y + 1}</th>
              {row.map((value, x) => {
                let isLastMove = lastPlay.x === x && lastPlay.y === y
                let isWinning = winningGrid[y][x]
                let isHint =
                  hintIsCurrent && state.hint?.x === x && state.hint?.y === y
                // e.g. "J10, black, move 1, last move"
                let ariaLabel = [
                  positionToString({ x, y }),
                  STONE_NAME[value],
                  value !== 0 && `move ${moveNumberGrid[y][x]}`,
                  isLastMove && "last move",
                  isWinning && "winning line",
                  isHint && "hint",
                ]
                  .filter(Boolean)
                  .join(", ")
                return (
                  <td key={x}>
                    <Cross
                      onKeyDown={handleKeyDown}
                      onClick={handleBoardClick}
                      disabled={disableBoardCrosses}
                      playable={isHumanTurn && value === 0}
                      className={
                        (isLastMove ? "cross--highlight " : "") +
                        (isWinning ? "cross--winning " : "") +
                        (isHint ? "cross--hint " : "") +
                        (pending?.x === x && pending?.y === y
                          ? "cross--pending"
                          : "")
                      }
                      ariaLabel={ariaLabel}
                      value={value}
                      label={
                        state.moveNumbers ? moveNumberGrid[y][x] : undefined
                      }
                      position={{ x, y }}
                    />
                  </td>
                )
              })}
              <th>{y + 1}</th>
            </tr>
          ))}
          {horizontalHeader}
        </tbody>
      </table>
    </div>
  )
}
