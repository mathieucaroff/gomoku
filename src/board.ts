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

/**
 * The stones of every line of five or more of the same color. Usually empty,
 * or one line of five, but a single move can complete several lines.
 */
export function findWinningLines(board: Board): Position[] {
  let result: Position[] = []
  let size = board.length
  let at = (x: number, y: number) =>
    0 <= x && x < size && 0 <= y && y < size ? board[y][x] : 0
  let directions = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let color = board[y][x]
      if (color === 0) {
        continue
      }
      for (let [dx, dy] of directions) {
        // only count each run from its first stone
        if (at(x - dx, y - dy) === color) {
          continue
        }
        let length = 1
        while (at(x + dx * length, y + dy * length) === color) {
          length++
        }
        if (length >= 5) {
          for (let k = 0; k < length; k++) {
            result.push({ x: x + dx * k, y: y + dy * k })
          }
        }
      }
    }
  }
  return result
}

/**
 * Whether nobody can win any more: every line of five holds stones of both
 * colors. Expects a board without a winning line.
 */
export function isDraw(board: Board): boolean {
  let size = board.length
  let directions = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (let [dx, dy] of directions) {
        let endX = x + 4 * dx
        let endY = y + 4 * dy
        if (endX < 0 || endX >= size || endY < 0 || endY >= size) {
          continue
        }
        let colors = 0 // bit 1: first player, bit 2: second player
        for (let k = 0; k < 5; k++) {
          colors |= board[y + k * dy][x + k * dx]
        }
        if (colors !== 3) {
          return false // this line can still be completed
        }
      }
    }
  }
  return true
}
