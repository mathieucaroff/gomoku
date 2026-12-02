// The plausible moves already computed, kept until the page is closed or
// refreshed: computing them can take a while, and their result only depends
// on the position.

import { getBoard } from "../board"
import { Position } from "../type"

const memo = new Map<string, Position[]>()

/** The position, whatever the order of the moves which led to it */
function keyOf(size: number, moveHistory: Position[]) {
  return `${size}:${getBoard(moveHistory, size)
    .map((row) => row.join(""))
    .join("/")}`
}

/** The plausible moves of the position, if they were computed already */
export function recallPlausible(size: number, moveHistory: Position[]) {
  return memo.get(keyOf(size, moveHistory)) ?? null
}

export function rememberPlausible(
  size: number,
  moveHistory: Position[],
  squares: Position[],
) {
  memo.set(keyOf(size, moveHistory), squares)
}
