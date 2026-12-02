import { expect, test } from "bun:test"
import { position } from "../testing"
import { recallPlausible, rememberPlausible } from "./plausibleMemo"

test("the plausible moves are recalled for the same position", () => {
  let squares = [{ x: 4, y: 7 }]
  let { moveHistory } = position("E8 A1 F8 A2", 15)
  expect(recallPlausible(15, moveHistory)).toBeNull()
  rememberPlausible(15, moveHistory, squares)
  expect(recallPlausible(15, moveHistory)).toEqual(squares)
  // the same stones, played in another order
  expect(recallPlausible(15, position("F8 A2 E8 A1", 15).moveHistory)).toEqual(
    squares,
  )
  // other positions: the colors swapped, a stone less, another size
  expect(
    recallPlausible(15, position("A1 E8 A2 F8", 15).moveHistory),
  ).toBeNull()
  expect(recallPlausible(15, position("E8 A1 F8", 15).moveHistory)).toBeNull()
  expect(
    recallPlausible(19, position("E8 A1 F8 A2", 19).moveHistory),
  ).toBeNull()
})
