import { describe, expect, test } from "bun:test"
import { pairs, positionToString } from "./utils"

describe("positionToString", () => {
  test("names the column with a letter and the row with a number", () => {
    expect(positionToString({ x: 0, y: 0 })).toBe("A1")
    expect(positionToString({ x: 9, y: 9 })).toBe("J10")
    expect(positionToString({ x: 25, y: 25 })).toBe("Z26")
  })
})

describe("pairs", () => {
  test("groups the moves by two, the last pair may be incomplete", () => {
    expect(pairs([1, 2, 3])).toEqual([[1, 2], [3]] as any)
    expect(pairs([])).toEqual([])
  })
})
