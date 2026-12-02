import React, { KeyboardEvent, useRef } from "react"
import { getSquareLabel } from "../../game/view"
import { GomokuGame } from "../../game/useGomokuGame"
import { Position } from "../../type"
import { Cross } from "../Cross/Cross"
import { HorizontalScoreBar } from "../HorizontalScoreBar/HorizontalScoreBar"

/** The score bar and the board, with its coordinates */
export function Board({ game }: { game: GomokuGame }) {
  let { state, view, actions } = game

  // Whether a click comes from a touch screen, see actions.clickSquare
  let lastPointerTypeRef = useRef("mouse")
  let handleClick =
    (position: Position) => (event: React.MouseEvent<HTMLButtonElement>) => {
      let pointerType =
        (event.nativeEvent as PointerEvent).pointerType ||
        lastPointerTypeRef.current
      // event.detail is 0 for a click from the keyboard
      let isTouch = event.detail !== 0 && ["touch", "pen"].includes(pointerType)
      actions.clickSquare(position, isTouch)
    }

  // The arrow keys move the focus on the board
  let handleKeyDown =
    (position: Position) => (event: KeyboardEvent<HTMLButtonElement>) => {
      let { x, y } = position
      let dx = 0
      let dy = 0
      if (event.code === "ArrowLeft") {
        dx = -1
      } else if (event.code === "ArrowRight") {
        dx = 1
      } else if (event.code === "ArrowUp") {
        dy = -1
      } else if (event.code === "ArrowDown") {
        dy = 1
      } else {
        return
      }

      event.preventDefault()

      document
        .querySelector<HTMLButtonElement>(
          `.board tr:nth-of-type(${y + 1 + dy}) td:nth-of-type(${
            x + 1 + dx
          }) button`,
        )
        ?.focus?.()
    }

  let horizontalHeader = (
    <tr>
      <th></th>
      {view.shownBoard.map((_, k) => (
        <th key={k}>{(k + 10).toString(36).toUpperCase()}</th>
      ))}
      <th></th>
    </tr>
  )

  return (
    <table
      className={`board board--turn-${view.shownTurn}`}
      aria-label="Board"
      onPointerDown={(event) => {
        lastPointerTypeRef.current = event.pointerType
      }}
    >
      <thead>
        {view.scoreBar !== "absent" && (
          <tr
            style={{
              visibility: view.scoreBar === "hidden" ? "hidden" : undefined,
            }}
          >
            <td colSpan={state.size + 2} style={{ padding: "0" }}>
              <HorizontalScoreBar score={view.score} />
            </td>
          </tr>
        )}
        {horizontalHeader}
      </thead>
      <tbody>
        {view.shownBoard.map((row, y) => (
          <tr key={y}>
            <th>{y + 1}</th>
            {row.map((value, x) => {
              let isLastMove = view.lastPlay.x === x && view.lastPlay.y === y
              let assist = view.assistGrid[y][x]
              let isPending = view.pending?.x === x && view.pending?.y === y
              return (
                <td key={x}>
                  <Cross
                    onKeyDown={handleKeyDown}
                    onClick={handleClick}
                    disabled={view.shownWinningLines.length > 0}
                    playable={view.isHumanTurn && value === 0}
                    className={
                      (isLastMove ? "cross--highlight " : "") +
                      (view.winningGrid[y][x] ? "cross--winning " : "") +
                      // the plausible moves look like the hints
                      (assist === "plausible"
                        ? "cross--hint cross--plausible "
                        : assist
                          ? "cross--hint "
                          : "") +
                      (isPending ? "cross--pending" : "")
                    }
                    ariaLabel={getSquareLabel(state, view, { x, y })}
                    value={value}
                    label={
                      state.moveNumbers ? view.moveNumberGrid[y][x] : undefined
                    }
                    position={{ x, y }}
                  />
                </td>
              )
            })}
            <th>{y + 1}</th>
          </tr>
        ))}
        {horizontalHeader}
      </tbody>
    </table>
  )
}
