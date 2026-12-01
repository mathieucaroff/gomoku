export type Turn = 1 | 2

type Square = 0 | 1 | 2

export type Board = Square[][]

export interface Position {
  x: number
  y: number
}

export type Move = Position & { potential: number }

export type PotentialGrid = number[][][]

export const ENGINE_ARRAY = [
  "basicOne",
  "basicTwo",
  "pvsOne",
  "pvsTwo",
  "defensiveOne",
  "master",
] as const
export type Engine = (typeof ENGINE_ARRAY)[number]

export const VERSUS_ARRAY = [
  "humanAi",
  "aiHuman",
  "humanHuman",
  "aiAi",
] as const
export type Versus = (typeof VERSUS_ARRAY)[number]

/**
 * When the score bar shows: always, never, or smart: not during a game a
 * human plays, as it would work as a hint
 */
export const SCORE_BAR_ARRAY = ["always", "smart", "hidden"] as const
export type ScoreBar = (typeof SCORE_BAR_ARRAY)[number]

export interface GomokuEngine {
  getMove(remaining: () => number, beginning: number): GetMoveOutput
}

export interface GetMoveOutput {
  gameover: boolean
  moveArray: Position[]
}

export interface GomokuInitProp {
  turn: Turn
  moveHistory: Position[]
  board?: Board
  gameoverRef?: { current: boolean }
  bestMoveArray?: Position[]
  potentialGrid?: PotentialGrid
}

export interface GomokuBasicEngine extends GomokuEngine {
  init(prop: GomokuInitProp): GomokuBasicEngine
  processBoard(): GomokuBasicEngine
  aiProcessing(): GomokuBasicEngine
  get(): {
    gameoverRef: { current: boolean }
    bestMoveArray: Position[]
    potentialGrid: PotentialGrid
  }
}

export interface GomokuPvsOptionObject {
  basicEngine: GomokuBasicEngine
  verbose: boolean
  moveHistory: Position[]
  depthDampeningFactor?: number
  dynamicLimit: (depth: number, halfMoveCount: number) => number
}

export interface GomokuConfig {
  engine: Engine
  secondEngine: "same" | Engine
  versus: Versus
  /** the width and height of the board, between 5 and 26 */
  size: number
  maximumThinkingTime: number
  /** undefined to follow the system theme */
  dark: boolean | number | undefined
  verbose: boolean
  moveNumbers: boolean | number
  /** undefined to use the saved preference */
  scoreBar: ScoreBar | undefined
  playerColors: string
  highlightColors: string
  game: string
}
