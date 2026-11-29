import { Board, Position, Turn } from "./type"

export const DEFAULT_BOARD_SIZE = 19
export const MINIMUM_BOARD_SIZE = 5
// Columns are labelled with a single letter, from A to Z
export const MAXIMUM_BOARD_SIZE = 26
// The sizes offered in the UI; other sizes can be set from the URL
export const BOARD_SIZE_OPTIONS = [13, 15, 17, 19]

export function parseBoardSize(value: unknown) {
  let size = Math.round(Number(value))
  if (typeof value === "boolean" || Number.isNaN(size)) {
    return DEFAULT_BOARD_SIZE
  }
  return Math.min(MAXIMUM_BOARD_SIZE, Math.max(MINIMUM_BOARD_SIZE, size))
}

export function getBoard(moveHistory: Position[], size: number) {
  let board: Board = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 0),
  )
  let turn: Turn = 1
  moveHistory.forEach(({ x, y }) => {
    board[y][x] = turn
    turn = (3 - turn) as Turn
  })
  return board
}

export function getTurn(moveHistory: Position[]) {
  return ((moveHistory.length % 2) + 1) as Turn
}

/** The 5x5 area at the center of the board, where the first move is played */
export function getOpeningMoveArray(size: number): Position[] {
  let start = Math.max(0, Math.floor((size - 5) / 2))
  return Array.from({ length: 25 }, (_, k) => ({
    x: start + (k % 5),
    y: start + Math.floor(k / 5),
  }))
}
