import { createElement } from "react"
import { createRoot } from "react-dom/client"

import * as packageInfo from "../package.json"
import { Game } from "./game/Game"
import { githubCornerHTML } from "./lib/githubCorner"
import { createStyleSheet } from "./lib/styleSheet"
import { ensureSpacelessURL, resolveSearch } from "./lib/urlParameter"

import { DEFAULT_BOARD_SIZE } from "./board"
import "./style.css"
import {
  ENGINE_ARRAY,
  GomokuConfig,
  SCORE_BAR_ARRAY,
  ScoreBar,
  Versus,
  VERSUS_ARRAY,
} from "./type"

const defaultConfig: GomokuConfig = {
  engine: "basicOne",
  versus: "humanAi",
  secondEngine: "same",
  size: DEFAULT_BOARD_SIZE,
  maximumThinkingTime: 2_000,
  // undefined: follow the system theme
  dark: undefined,
  verbose: false,
  moveNumbers: false,
  scoreBar: undefined,
  playerColors: "000:fff",
  highlightColors: "0f0:0f0",
  game: "",
}

function getConfig(location: Location): GomokuConfig {
  let config = resolveSearch<GomokuConfig>(location, {
    ...(Object.fromEntries(
      Object.entries(defaultConfig).map(([key, value]) => [key, () => value]),
    ) as any),
  })

  // Replace invalid URL values with the default ones, rather than crashing
  let raw = new URLSearchParams(location.search)
  let checked = <K extends keyof GomokuConfig>(
    key: K,
    isValid: (value: unknown) => boolean,
    value: unknown = config[key],
  ): GomokuConfig[K] => {
    if (isValid(value)) {
      return value as GomokuConfig[K]
    }
    console.warn(`Invalid URL parameter ${key}=${raw.get(key)}, ignored`)
    return defaultConfig[key]
  }
  // Text parameters are read as is: resolveSearch turns "000" into 0
  let text = (key: keyof GomokuConfig) =>
    raw.has(key) ? raw.get(key) : defaultConfig[key]
  let isColorList = (value: unknown) =>
    typeof value === "string" && /^[0-9a-f]{3,8}(:[0-9a-f]{3,8})?$/i.test(value)

  return {
    ...config,
    engine: checked("engine", (v) => ENGINE_ARRAY.includes(v as any)),
    secondEngine: checked(
      "secondEngine",
      (v) => v === "same" || ENGINE_ARRAY.includes(v as any),
    ),
    versus: checked("versus", (v) => VERSUS_ARRAY.includes(v as Versus)),
    scoreBar: checked(
      "scoreBar",
      (v) => v === undefined || SCORE_BAR_ARRAY.includes(v as ScoreBar),
    ),
    maximumThinkingTime: checked(
      "maximumThinkingTime",
      (v) => typeof v === "number" && v > 0 && Number.isFinite(v),
    ),
    playerColors: checked("playerColors", isColorList, text("playerColors")),
    highlightColors: checked(
      "highlightColors",
      isColorList,
      text("highlightColors"),
    ),
    // an empty game= parameter means no move
    game: checked("game", (v) => typeof v === "string", text("game") ?? ""),
  }
}

async function main() {
  ensureSpacelessURL(location)

  let cornerDiv = document.createElement("div")
  cornerDiv.innerHTML = githubCornerHTML(
    packageInfo.repository.url,
    packageInfo.version,
  )
  document.body.appendChild(cornerDiv)

  let config = getConfig(location)
  if (config.verbose) {
    console.log(config)
  }

  let styleSheet = createStyleSheet(document)
  styleSheet.insertRule(":root {}")
  let root = createRoot(document.getElementById("root")!)
  root.render(createElement(Game, { config, styleSheet }))

  // offline use, and installation as an app; sw.js only exists in the build
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("The game will not work offline:", error)
    })
  }
}

main()
