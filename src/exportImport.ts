import { Position } from "./type"
import { positionToString } from "./utils"

export function isValidCoordinate(n: number) {
  return 0 <= n && n < 19
}

export function exportGame(moveHistory: Position[]): string {
  return moveHistory
    .map((a, k) => {
      return positionToString(a) + (k % 2 === 0 ? " " : "\n")
    })
    .join("")
}

export function importGame(gameDescription: string): Position[] {
  if (gameDescription.trim() === "") {
    return []
  }

  let seen = new Set<string>()

  return gameDescription
    .trim()
    .split(/[^a-zA-Z0-9]+/)
    .map((token, k) => {
      let x = parseInt(token[0], 36) - 10
      let y = Number(token.slice(1)) - 1
      if (!isValidCoordinate(x) || !isValidCoordinate(y)) {
        throw new Error(`Failed to parse move ${k + 1}: "${token}"`)
      }
      let key = positionToString({ x, y })
      if (seen.has(key)) {
        throw new Error(`Move ${k + 1} (${key}) plays on an occupied square`)
      }
      seen.add(key)
      return { x, y }
    })
}
