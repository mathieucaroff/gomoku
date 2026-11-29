import { Board, Position, Turn } from "./type"

export function getBoard(moveHistory: Position[]) {
  let board: Board = Array.from({ length: 19 }, () =>
    Array.from({ length: 19 }, () => 0),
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
