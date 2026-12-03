import React, { useEffect, useRef } from "react"
import { GomokuGame } from "../../game/useGomokuGame"
import { Position, Turn } from "../../type"
import { pairs, positionToString } from "../../utils"
import { Cross } from "../Cross/Cross"

/** The replay buttons and the moves, which show their position when clicked */
export function History({ game }: { game: GomokuGame }) {
  let { state, view, actions } = game
  let { shownLength, isReplaying } = view

  // Scroll down when a row is added
  let historyScrollRef = useRef<HTMLDivElement>(null)
  let lastHistoryHalfLengthRef = useRef(state.moveHistory.length)
  useEffect(() => {
    let halfLength = Math.floor((state.moveHistory.length + 1) / 2)
    if (halfLength > lastHistoryHalfLengthRef.current) {
      historyScrollRef.current?.scrollTo(
        0,
        historyScrollRef.current.scrollHeight,
      )
    }
    lastHistoryHalfLengthRef.current = halfLength
  }, [state.moveHistory.length])

  /**
   * The arrow keys move through the table, showing each move: left and right
   * go to the previous and next move, up and down to the row above or below
   */
  let handleMoveKeyDown = (event: React.KeyboardEvent, index: number) => {
    let step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[
      event.code
    ]
    if (step === undefined) {
      return
    }
    event.preventDefault()
    let target = index + step
    if (target < 0 || target >= state.moveHistory.length) {
      return
    }
    historyScrollRef.current
      ?.querySelector<HTMLButtonElement>(`[data-move-index="${target}"]`)
      ?.focus()
    actions.showPosition(target + 1)
  }

  let renderMove = (move: Position, index: number) => (
    <td
      className={
        isReplaying && shownLength === index + 1 ? "history-shown" : ""
      }
    >
      <button
        className="history-move"
        title="Show the position after this move"
        data-move-index={index}
        onClick={() => actions.showPosition(index + 1)}
        onKeyDown={(event) => handleMoveKeyDown(event, index)}
      >
        <Cross value={((index % 2) + 1) as Turn} textual />{" "}
        {positionToString(move)}
      </button>
    </td>
  )

  return (
    <div className="historyContainer">
      <div className="replay">
        <button
          title="First position"
          aria-label="First position"
          disabled={shownLength === 0}
          onClick={() => actions.showPosition(0)}
        >
          ⏮
        </button>
        <button
          title="Previous move ([)"
          aria-label="Previous move"
          disabled={shownLength === 0}
          onClick={() => actions.showPosition(shownLength - 1)}
        >
          ◀
        </button>
        <button
          title="Next move (])"
          aria-label="Next move"
          disabled={!isReplaying}
          onClick={() => actions.showPosition(shownLength + 1)}
        >
          ▶
        </button>
        <button
          title="Current position"
          aria-label="Current position"
          disabled={!isReplaying}
          onClick={() => actions.showPosition(Infinity)}
        >
          ⏭
        </button>{" "}
        {isReplaying && (
          <>
            <span>
              move {shownLength} of {state.moveHistory.length}
            </span>{" "}
            <button
              title="Drop the moves after this position and play on from it"
              onClick={actions.continueFromHere}
            >
              Continue from here
            </button>
          </>
        )}
      </div>
      {/* the header stays at the top when the moves scroll */}
      <div className="history-scroll" ref={historyScrollRef}>
        <table className="history">
          <colgroup>
            <col span={1} style={{ width: "14%" }} />
            <col span={1} style={{ width: "43%" }} />
            <col span={1} style={{ width: "43%" }} />
          </colgroup>
          <thead>
            <tr>
              <th>n°</th>
              <th colSpan={2}>move</th>
            </tr>
          </thead>
          <tbody>
            {pairs(state.moveHistory).map(([a, b], k) => (
              <tr key={k}>
                <td>{k + 1}</td>
                {renderMove(a, 2 * k)}
                {b ? renderMove(b, 2 * k + 1) : <td />}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
