import React from "react"
import { exportGame } from "../../exportImport"
import { GomokuGame } from "../../game/useGomokuGame"
import { UrlExportButton } from "../UrlExportButton/UrlExportButton"

/** The game as text, to edit and import, and its export to the URL */
export function ImportExport({ game }: { game: GomokuGame }) {
  let { state, actions } = game
  return (
    <div className="importExport">
      <div>
        <textarea
          cols={7}
          aria-label="Moves of the game, to edit and import"
          value={state.importExportGame}
          onChange={(event) => actions.setImportText(event.target.value)}
        />
      </div>
      <div>
        <button
          onClick={actions.importText}
          disabled={state.importExportGame === exportGame(state.moveHistory)}
        >
          Import game
        </button>
      </div>
      <div>
        <UrlExportButton
          // The size is needed to read the game back on the same board
          propertyNameArray={["game", "size"]}
          targetObject={{ game: state.moveHistory, size: state.size }}
          text="Copy game link"
          transform={{
            game: (moveHistory) =>
              exportGame(moveHistory).replace(/ /g, "_").replace(/\n/g, "+"),
          }}
        />
      </div>
    </div>
  )
}
