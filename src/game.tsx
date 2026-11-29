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
import type { AiRequest, AiResponse } from "./ai.worker"
import {
  BOARD_SIZE_OPTIONS,
  findWinningLines,
  getBoard,
  parseBoardSize,
} from "./board"
import { GomokuAiOne } from "./core/gomokuAiOne"
import { exportGame, importGame } from "./exportImport"
import { Engine, GomokuConfig, Position, Turn, Versus } from "./type"
import { pairs, positionToString } from "./utils"
import { useSystemDark } from "./lib/useSystemDark"

type Theme = "system" | "light" | "dark"

export function Game(prop: {
  config: GomokuConfig
  styleSheet: CSSStyleSheet
}) {
  let { config, styleSheet } = prop
  /** /\ state /\ */
  let [state, setState] = useState(() => {
    let size = parseBoardSize(config.size)
    let moveHistory: Position[] = []
    let importError = ""
    try {
      moveHistory = importGame(config.game, size)
    } catch (e: any) {
      importError = e.message
    }
    return {
      // Without a dark URL parameter, follow the system theme
      theme: (config.dark === undefined
        ? "system"
        : !!+config.dark
          ? "dark"
          : "light") as Theme,
      engine: config.engine,
      secondEngine: config.secondEngine,
      versus: config.versus,
      size,
      moveNumbers: !!+config.moveNumbers,
      moveHistory,
      importExportGame: importError ? config.game : exportGame(moveHistory),
      importError,
    }
  })
  /** \/ state \/ */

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
  let board = getBoard(state.moveHistory, state.size)
  // moveNumberGrid[y][x] is the 1-based number of the move played at (x, y)
  let moveNumberGrid = board.map((row) => row.map(() => 0))
  state.moveHistory.forEach(({ x, y }, k) => {
    moveNumberGrid[y][x] = k + 1
  })
  let winningGrid = board.map((row) => row.map(() => false))
  findWinningLines(board).forEach(({ x, y }) => {
    winningGrid[y][x] = true
  })
  let turn = ((state.moveHistory.length % 2) + 1) as Turn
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

  let score: number = 0

  let { gameover, moveArray } = new GomokuAiOne(
    board,
    turn,
    state.moveHistory,
  ).getMove()
  let disableBoardCrosses = gameover
  let isHumanTurn =
    state.versus === "humanHuman" ||
    (state.versus === "humanAi" && turn === 1) ||
    (state.versus === "aiHuman" && turn === 2)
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
  ) : moveArray.length === 0 ? (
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
      <col span={1} style={{ width: "5%" }} />
      <col span={1} style={{ width: "6%" }} />
      <col span={1} style={{ width: "40%" }} />
      <col span={1} style={{ width: "6%" }} />
      <col span={1} style={{ width: "40%" }} />
    </colgroup>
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
    if (!isAiTurn || gameover) {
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
    let worker = new Worker(new URL("./ai.worker.ts", import.meta.url), {
      type: "module",
    })
    worker.onmessage = (event: MessageEvent<AiResponse>) => {
      worker.terminate()
      let { gameover, moveArray } = event.data
      if (gameover || moveArray.length === 0) {
        return
      }
      let { x, y } = moveArray[Math.floor(Math.random() * moveArray.length)]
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
    }
    worker.onerror = (event) => {
      console.error("AI worker error:", event.message)
    }
    let request: AiRequest = {
      engine,
      size: state.size,
      moveHistory: requestMoveHistory,
      maximumThinkingTime: +config.maximumThinkingTime,
      verbose: config.verbose,
    }
    worker.postMessage(request)

    return () => worker.terminate()
  }, [
    state.versus,
    state.engine,
    state.secondEngine,
    state.size,
    state.moveHistory,
  ])
  /** \/ play useEffect \/ */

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
    let inProgress = state.moveHistory.length > 0 && !gameover
    if (inProgress && !confirm("Changing the board size starts a new game.")) {
      return
    }
    setState((state) => ({
      ...state,
      size,
      moveHistory: [],
      importExportGame: exportGame([]),
      importError: "",
    }))
  }
  // A size set from the URL may not be one of the options
  let sizeOptionArray = BOARD_SIZE_OPTIONS.includes(state.size)
    ? BOARD_SIZE_OPTIONS
    : [...BOARD_SIZE_OPTIONS, state.size].sort((a, b) => a - b)

  let handleThemeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    setState((state) => ({ ...state, theme: event.target.value as Theme }))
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

  let handleGoBack = (time: number) => () => {
    let moveHistory = state.moveHistory.slice(0, time)
    setState((state) => ({
      ...state,
      moveHistory,
      importExportGame: exportGame(moveHistory),
      importError: "",
    }))
  }
  let handlePlayAgain = () => {
    setState((state) => ({
      ...state,
      moveHistory: [],
      importExportGame: exportGame([]),
      importError: "",
    }))
  }
  let handlePlay = (position: Position) => () => {
    setState((state) => {
      let { x, y } = position
      let turn = ((state.moveHistory.length % 2) + 1) as Turn
      let validVersus =
        state.versus === "humanHuman" ||
        (state.versus === "humanAi" && turn === 1) ||
        (state.versus === "aiHuman" && turn === 2)
      if (!validVersus) {
        return state
      }
      if (state.moveHistory.some((move) => move.x === x && move.y === y)) {
        return state
      }
      let moveHistory = [...state.moveHistory, { x, y }]
      return {
        ...state,
        moveHistory,
        importExportGame: exportGame(moveHistory),
        importError: "",
      }
    })
  }
  /** \/ handlers \/ */

  return (
    <div className="field">
      <div className="general-info">
        <div className="info">
          <a className="no-link-decoration" href="/">
            <h1>Gomoku</h1>
          </a>
          <p style={{ maxWidth: "300px" }}>
            Fill a row, a column or a diagonal of five consecutive cross of your
            color to win.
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
              title={`Undo (${undoCount})`}
              onClick={() => {
                setState((state) => {
                  let moveHistory = state.moveHistory.slice(0, -undoCount)
                  return {
                    ...state,
                    moveHistory,
                    importExportGame: exportGame(moveHistory),
                  }
                })
              }}
            >
              Undo last move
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
          {(gameover || moveArray.length === 0) && (
            <Modal className="game-status-modal">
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
            {gameover || moveArray.length === 0 ? (
              <button onClick={handlePlayAgain}>Play again</button>
            ) : null}
          </p>
          <p style={{ color: "red" }}>{state.importError}</p>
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
                propertyNameArray={["game"]}
                targetObject={{ game: state.moveHistory }}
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
            <table className="history history-header">
              {historyColgroup}
              <thead>
                <tr>
                  <th>n°</th>
                  <th colSpan={4}>move</th>
                </tr>
              </thead>
            </table>
            <table className="history history-body" ref={historyBodyRef}>
              {historyColgroup}
              <tbody>
                {pairs(state.moveHistory).map(([a, b], k) => (
                  <tr key={k}>
                    <td>{k + 1}</td>
                    <td>
                      <button title="go back" onClick={handleGoBack(2 * k)}>
                        ⮌
                      </button>
                    </td>
                    <td>
                      <Cross value={1} textual /> {positionToString(a)}
                    </td>
                    {b ? (
                      <>
                        <td>
                          <button
                            title="go back"
                            onClick={handleGoBack(2 * k + 1)}
                          >
                            ⮌
                          </button>
                        </td>
                        <td>
                          <Cross value={2} textual /> {positionToString(b)}
                        </td>
                      </>
                    ) : (
                      ""
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <table className={`board board--turn-${turn}`}>
        <thead>
          {/* <tr>
            <td colSpan={(board[0]?.length ?? 0) + 2} style={{ padding: "0" }}>
              <HorizontalScoreBar score={score} />
            </td>
          </tr> */}
          {horizontalHeader}
        </thead>
        <tbody>
          {board.map((row, y) => (
            <tr key={y}>
              <th>{y + 1}</th>
              {row.map((value, x) => {
                let lastPlay = state.moveHistory.slice(-1)[0] ?? {}
                return (
                  <td key={x}>
                    <Cross
                      onKeyDown={handleKeyDown}
                      onClick={({ x, y }) => handlePlay({ x, y })}
                      disabled={disableBoardCrosses}
                      playable={isHumanTurn && value === 0}
                      className={
                        (lastPlay.x === x && lastPlay.y === y
                          ? "cross--highlight "
                          : "") + (winningGrid[y][x] ? "cross--winning" : "")
                      }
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
