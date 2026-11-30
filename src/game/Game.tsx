import React from "react"
import { Board } from "../components/Board/Board"
import { GameControls } from "../components/GameControls/GameControls"
import { History } from "../components/History/History"
import { ImportExport } from "../components/ImportExport/ImportExport"
import { Settings } from "../components/Settings/Settings"
import { GomokuConfig } from "../type"
import { useGomokuGame } from "./useGomokuGame"
import { getAnnouncement } from "./view"

export function Game(prop: {
  config: GomokuConfig
  styleSheet: CSSStyleSheet
}) {
  let game = useGomokuGame(prop.config, prop.styleSheet)

  // The class names and nesting are used by the narrow screen layout of
  // style.css, which reorders the title, the board and the controls
  return (
    <div className="field layout">
      <div className="visually-hidden" role="status" aria-live="polite">
        {getAnnouncement(game.state, game.view)}
      </div>
      <div className="general-info">
        <div className="info">
          <a className="no-link-decoration" href="/">
            <h1>Gomoku</h1>
          </a>
          <p style={{ maxWidth: "300px" }}>
            Fill a row, a column or a diagonal with five consecutive stones of
            your color to win.
          </p>
          <Settings game={game} />
          <GameControls game={game} />
        </div>
        <div className="field">
          <ImportExport game={game} />
          <History game={game} />
        </div>
      </div>
      <Board game={game} />
    </div>
  )
}
