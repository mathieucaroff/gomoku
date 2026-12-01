import React from "react"
import { BOARD_SIZE_OPTIONS } from "../../board"
import { Theme } from "../../game/state"
import { GomokuGame } from "../../game/useGomokuGame"
import { Engine, ScoreBar, Versus } from "../../type"
import { UrlExportButton } from "../UrlExportButton/UrlExportButton"

const versusOptionArray: Record<Versus, string> = {
  humanAi: "Human vs AI",
  aiHuman: "AI vs Human",
  humanHuman: "Human vs Human",
  aiAi: "AI vs AI",
}

const engineOptionArray: Record<Engine, string> = {
  defensiveOne: "Defensive one (easy)",
  basicOne: "One (normal)",
  pvsOne: "PVS-one (normal-hard)",
  basicTwo: "Two (very hard)",
  pvsTwo: "PVS-two (very very hard)",
  master: "Master (strongest)",
}

/** The game mode, engines, board size and display settings */
export function Settings({ game }: { game: GomokuGame }) {
  let { state, actions } = game

  // A size set from the URL may not be one of the options
  let sizeOptionArray = BOARD_SIZE_OPTIONS.includes(state.size)
    ? BOARD_SIZE_OPTIONS
    : [...BOARD_SIZE_OPTIONS, state.size].sort((a, b) => a - b)

  return (
    <>
      <div>
        <label>
          Game mode:{" "}
          <select
            onChange={(event) =>
              actions.setVersus(event.target.value as Versus)
            }
            value={state.versus}
          >
            {Object.entries(versusOptionArray).map(([value, text]) => (
              <option {...{ value, key: value }}>{text}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <label>
          Engine:{" "}
          <select
            onChange={(event) =>
              actions.setEngine(event.target.value as Engine)
            }
            value={state.engine}
          >
            {Object.entries(engineOptionArray).map(([value, text]) => (
              <option {...{ value, key: value }}>{text}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <label>
          Second Engine:{" "}
          <select
            onChange={(event) =>
              actions.setSecondEngine(event.target.value as "same" | Engine)
            }
            value={state.secondEngine}
          >
            <option value="same">
              Same (
              {engineOptionArray[state.engine].replace(/ ?\([^()]*\)/, "")})
            </option>
            {Object.entries(engineOptionArray).map(([value, text]) => (
              <option {...{ value, key: value }}>{text}</option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <label>
          Board size:{" "}
          <select
            onChange={(event) => actions.setSize(+event.target.value)}
            value={state.size}
          >
            {sizeOptionArray.map((size) => (
              <option key={size} value={size}>
                {size}x{size}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <label>
          <input
            type="checkbox"
            checked={state.moveNumbers}
            onChange={(event) => actions.setMoveNumbers(event.target.checked)}
          />{" "}
          Move numbers
        </label>
      </div>
      <div>
        <label>
          Score bar:{" "}
          <select
            onChange={(event) =>
              actions.setScoreBar(event.target.value as ScoreBar)
            }
            value={state.scoreBar}
            title="Smart: hidden while you play, as it would give a hint; shown when replaying, once the game is over, and between two AIs"
          >
            <option value="always">Always</option>
            <option value="smart">Smart (not while you play)</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
      </div>
      <div>
        <label>
          Theme:{" "}
          <select
            onChange={(event) => actions.setTheme(event.target.value as Theme)}
            value={state.theme}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </div>
      <div>
        <UrlExportButton
          propertyNameArray={[
            "versus",
            "engine",
            "secondEngine",
            "size",
            "dark",
            "moveNumbers",
            "scoreBar",
          ]}
          targetObject={{
            ...state,
            // undefined removes the parameter, to follow the system theme
            dark: state.theme === "system" ? undefined : state.theme === "dark",
          }}
          text="Copy settings link"
        />
      </div>
    </>
  )
}
