// Helpers for the unit tests

import { getBoard, getTurn } from "./board"
import { importGame } from "./exportImport"

/** The moves, board and turn of a game written like "J10 K11 J11" */
export function position(moves: string, size = 19) {
  let moveHistory = importGame(moves, size)
  return {
    moveHistory,
    board: getBoard(moveHistory, size),
    turn: getTurn(moveHistory),
  }
}

/** A localStorage in memory, as Bun has none */
export function installMemoryStorage() {
  let data = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, String(value)),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size
    },
  }
  return data
}
