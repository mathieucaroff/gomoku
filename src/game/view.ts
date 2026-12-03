import { findWinningLines, getBoard, getTurn, isDraw } from "../board"
import { evaluate } from "../core/evaluate"
import { Engine, Position, ScoreBar, Turn, Versus } from "../type"
import { positionToString, STONE_NAME } from "../utils"
import { GameState } from "./state"

/** The engines as the settings list them, with their difficulty */
export const ENGINE_LABEL: Record<Engine, string> = {
  defensiveOne: "Defensive one (easy)",
  basicOne: "One (normal)",
  pvsOne: "PVS-one (normal-hard)",
  basicTwo: "Two (very hard)",
  pvsTwo: "PVS-two (very very hard)",
  master: "Master (strongest)",
}

/** The name of an engine, without its difficulty */
export function getEngineName(engine: Engine) {
  return ENGINE_LABEL[engine].replace(/ ?\([^()]*\)/, "")
}

/** The engine that plays the given turn of an AI vs AI game */
export function getAiVsAiEngine(state: GameState, turn: Turn) {
  return turn === 2 && state.secondEngine !== "same"
    ? state.secondEngine
    : state.engine
}

/** Whether the human plays the given turn in this game mode */
export function isHumanTurn(versus: Versus, turn: Turn) {
  return (
    versus === "humanHuman" ||
    (versus === "humanAi" && turn === 1) ||
    (versus === "aiHuman" && turn === 2)
  )
}

/**
 * Against the AI, undo goes back to the previous position where it is the
 * human's turn: 1 move back while the AI is thinking or after the human won,
 * 2 moves back otherwise.
 */
export function getUndoCount(versus: Versus, moveCount: number) {
  if (versus === "humanAi" || versus === "aiHuman") {
    let humanParity = versus === "humanAi" ? 0 : 1
    if ((moveCount - 1) % 2 !== humanParity) {
      return 2
    }
  }
  return 1
}

/** Everything the page shows that derives from the state */
export function getGameView(state: GameState) {
  // board, turn, gameover and draw describe the live game, which the AI plays
  let board = getBoard(state.moveHistory, state.size)
  let turn = getTurn(state.moveHistory)
  let gameover = findWinningLines(board).length > 0
  // nobody can complete a line of five any more
  let draw = !gameover && isDraw(board)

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
  let lastPlay: Partial<Position> = shownHistory[shownLength - 1] ?? {}

  // A hint is only shown while the game is still in the position it was
  // asked for
  let assist =
    state.assist?.for === state.moveHistory && !isReplaying
      ? state.assist
      : null
  // assistGrid[y][x]: how the square is marked
  let assistGrid: ("hint" | "plausible" | null)[][] = shownBoard.map((row) =>
    row.map(() => null),
  )
  assist?.squares?.forEach(({ x, y }) => {
    assistGrid[y][x] = assist.kind === "plausible" ? "plausible" : "hint"
  })
  // Likewise for the square tapped once on touch screens
  let pending =
    state.pending &&
    state.pending.forHistory === state.moveHistory &&
    state.pending.forLength === shownLength
      ? state.pending.position
      : null

  return {
    board,
    turn,
    gameover,
    draw,
    /** the number of moves of each player, rounded up */
    moveCount: Math.ceil(state.moveHistory.length / 2),
    undoCount: getUndoCount(state.versus, state.moveHistory.length),
    shownLength,
    isReplaying,
    shownHistory,
    shownBoard,
    shownTurn,
    shownWinningLines,
    moveNumberGrid,
    winningGrid,
    lastPlay,
    /** whether the human can play in the shown position */
    isHumanTurn: isHumanTurn(state.versus, shownTurn),
    /** the evaluation of the shown position, from -1 to 1 */
    score: evaluate(shownBoard, shownTurn),
    /** the help shown, or being computed, for the current position */
    assist,
    assistIsPending: assist !== null && assist.squares === null,
    /** how far the help being computed is, when it reports it */
    assistProgress:
      assist !== null && assist.squares === null ? state.assistProgress : null,
    assistGrid,
    /** the empty squares of the game, to count the plausible moves out of */
    emptyCount: state.size * state.size - state.moveHistory.length,
    pending,
    scoreBar: getScoreBarDisplay(state.scoreBar, {
      isOver: gameover || draw,
      isReplaying,
      isAiVsAi: state.versus === "aiAi",
    }),
  }
}

/**
 * Whether the score bar is shown, hidden while keeping its room, or absent.
 * In the smart mode, it is hidden during a game a human plays, as it would
 * work as a hint, even while the AI thinks. It is shown when replaying,
 * once the game is over, and when two AIs play one another. Hidden, it
 * keeps its room, so that the board does not move when it appears.
 */
export function getScoreBarDisplay(
  mode: ScoreBar,
  {
    isOver,
    isReplaying,
    isAiVsAi,
  }: { isOver: boolean; isReplaying: boolean; isAiVsAi: boolean },
): "shown" | "hidden" | "absent" {
  if (mode === "hidden") {
    return "absent"
  }
  if (mode === "smart" && !isOver && !isReplaying && !isAiVsAi) {
    return "hidden"
  }
  return "shown"
}

export type GameView = ReturnType<typeof getGameView>

/**
 * What screen readers announce whenever it changes: the last move shown, the
 * end of the game and the hint
 */
export function getAnnouncement(state: GameState, view: GameView) {
  let { shownLength, shownHistory, isReplaying } = view
  let announcement = ""
  if (shownLength > 0) {
    let lastColor = ((shownLength - 1) % 2) + 1
    let where = positionToString(shownHistory[shownLength - 1])
    announcement = isReplaying
      ? `Showing move ${shownLength} of ${state.moveHistory.length}: ${STONE_NAME[lastColor]} at ${where}.`
      : `Move ${shownLength}: ${STONE_NAME[lastColor]} at ${where}.`
    if (view.shownWinningLines.length > 0) {
      let winner = STONE_NAME[lastColor]
      announcement += ` ${winner[0].toUpperCase()}${winner.slice(1)} wins.`
    } else if (view.draw && !isReplaying) {
      announcement += " Draw, nobody can win any more."
    }
  }
  return announcement + getAssistText(view)
}

/** What the help asked for found, as a sentence, or "" */
export function getAssistText({ assist, emptyCount }: GameView) {
  let squares = assist?.squares
  if (!assist || !squares) return ""
  let list = squares.map(positionToString)
  if (assist.kind === "hint") return ` Hint: ${list[0]}.`
  if (assist.kind === "halfHint") {
    return ` Half hint: ${list.join(" or ")}.`
  }
  if (squares.length === 0) {
    return " No plausible move: Master wins whatever you play."
  }
  let moves = squares.length === 1 ? "move" : "moves"
  return squares.length <= 5
    ? ` Plausible ${moves}: ${list.join(", ")}.`
    : ` ${squares.length} plausible ${moves} of ${emptyCount} empty squares.`
}

/** What screen readers say for a square, e.g. "J10, black, move 1, last move" */
export function getSquareLabel(
  state: GameState,
  view: GameView,
  { x, y }: Position,
) {
  let value = view.shownBoard[y][x]
  return [
    positionToString({ x, y }),
    STONE_NAME[value],
    value !== 0 && `move ${view.moveNumberGrid[y][x]}`,
    view.lastPlay.x === x && view.lastPlay.y === y && "last move",
    view.winningGrid[y][x] && "winning line",
    view.assistGrid[y][x],
  ]
    .filter(Boolean)
    .join(", ")
}
