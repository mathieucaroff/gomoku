import { Board, Turn } from "../type"

// The weight of a line of five positions holding n stones of a single color
const WEIGHT = [0, 1, 4, 16, 64]
// What having the move is worth, about the weight of a line of three. Every
// move adds weight for its player, so without it the score would swing
// towards whoever just played.
const TEMPO = 16
// The difference of weights at which the score reaches about 0.76
const SCALE = 200

/**
 * A quick static evaluation of a position, between -1 and 1: closer to 1 when
 * the first player is winning, closer to -1 when the second player is.
 *
 * It sums, for each player, the weights of the lines of five they can still
 * complete. A completed line, or a line of four for the player to move, is
 * decisive, and so are two lines of four with distinct empty squares for the
 * other player, since only one of them can be blocked.
 */
export function evaluate(board: Board, turn: Turn): number {
  let sum = [0, 0, 0]
  // the empty squares that complete a line of four, for each player
  let winningSquares = [new Set<number>(), new Set<number>(), new Set<number>()]
  let size = board.length

  let processLine = (x: number, y: number, dx: number, dy: number) => {
    let color = 0
    let count = 0
    let empty = -1
    for (let k = 0; k < 5; k++) {
      let c = board[y + dy * k][x + dx * k]
      if (c === 0) {
        empty = (y + dy * k) * size + (x + dx * k)
      } else if (color === 0 || c === color) {
        color = c
        count++
      } else {
        return // both colors: nobody can complete this line
      }
    }
    if (count === 5) {
      sum[color] = Infinity
    } else if (count === 4) {
      winningSquares[color].add(empty)
    } else {
      sum[color] += WEIGHT[count]
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x + 4 < size) processLine(x, y, 1, 0)
      if (y + 4 < size) processLine(x, y, 0, 1)
      if (x + 4 < size && y + 4 < size) processLine(x, y, 1, 1)
      if (x - 4 >= 0 && y + 4 < size) processLine(x, y, -1, 1)
    }
  }

  let sign = (color: number) => (color === 1 ? 1 : -1)
  let other = (3 - turn) as Turn

  for (let color of [1, 2]) {
    if (sum[color] === Infinity) {
      return sign(color)
    }
  }
  if (winningSquares[turn].size > 0) {
    return sign(turn) * 0.95
  }
  if (winningSquares[other].size >= 2) {
    return sign(other) * 0.9
  }

  if (sum[1] === 0 && sum[2] === 0 && winningSquares[other].size === 0) {
    return 0 // nobody can complete a line any more, or the board is empty
  }

  // a single four of the other player forces the player to move to block it
  sum[other] += winningSquares[other].size * WEIGHT[4]
  sum[turn] += TEMPO
  return Math.tanh((sum[1] - sum[2]) / SCALE)
}
