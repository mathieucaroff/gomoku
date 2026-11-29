import { Position } from "./type"
import { positionToString } from "./utils"

function isValidCoordinate(n: number, size: number) {
  return Number.isInteger(n) && 0 <= n && n < size
}

export function exportGame(moveHistory: Position[]): string {
  return moveHistory
    .map((a, k) => {
      return positionToString(a) + (k % 2 === 0 ? " " : "\n")
    })
    .join("")
}

export function importGame(gameDescription: string, size: number): Position[] {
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
      // 26 is the largest size a single letter column can express
      if (!isValidCoordinate(x, 26) || !isValidCoordinate(y, Infinity)) {
        throw new Error(`Failed to parse move ${k + 1}: "${token}"`)
      }
      let key = positionToString({ x, y })
      if (!isValidCoordinate(x, size) || !isValidCoordinate(y, size)) {
        throw new Error(
          `Move ${k + 1} (${key}) is outside of the ${size}x${size} board`,
        )
      }
      if (seen.has(key)) {
        throw new Error(`Move ${k + 1} (${key}) plays on an occupied square`)
      }
      seen.add(key)
      return { x, y }
    })
}
