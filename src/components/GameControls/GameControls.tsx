import React from "react"
import { AssistKind } from "../../game/state"
import { GomokuGame } from "../../game/useGomokuGame"
import { getAiVsAiEngine, getAssistText, getEngineName } from "../../game/view"
import { Turn } from "../../type"
import { Cross } from "../Cross/Cross"
import { Modal } from "../Modal/Modal"

const assistButtons: {
  kind: AssistKind
  text: string
  pendingText: string
  title: string
}[] = [
  {
    kind: "hint",
    text: "Hint",
    pendingText: "Thinking...",
    title: "Show the move the engine would play",
  },
  {
    kind: "halfHint",
    text: "Half hint",
    pendingText: "Thinking...",
    title: "Show the two best moves as Master sees them, for you to choose",
  },
  {
    kind: "plausible",
    text: "Plausible",
    pendingText: "Checking...",
    title:
      "Show the moves after which Master, the strongest engine, finds no win when deciding its reply, with its usual thinking time for each move: this can take a while",
  },
]

/**
 * The undo, hint and stop buttons, the game status with its end of game
 * modal, and the help texts
 */
export function GameControls({ game }: { game: GomokuGame }) {
  let { state, view, actions } = game
  let { turn, gameover, draw, moveCount, undoCount } = view
  let winner = (3 - turn) as Turn

  let maybeTheAiIsThinking =
    state.versus === "humanHuman" ||
    (state.versus === "humanAi" && turn === 1) ||
    (state.versus === "aiHuman" && turn === 2) ||
    gameover
      ? ""
      : ", the AI is thinking..."

  // The end of game message names the engines, when it tells them apart: in
  // an AI vs AI game, only if the two AIs use different engines
  let engineName = getEngineName(state.engine)
  let firstName = getEngineName(getAiVsAiEngine(state, 1))
  let secondName = getEngineName(getAiVsAiEngine(state, 2))
  let aiVsAiNamed = firstName !== secondName
  let equalityBetween =
    state.versus === "humanHuman"
      ? ""
      : state.versus !== "aiAi"
        ? ` with ${engineName}`
        : aiVsAiNamed
          ? ` between ${firstName} and ${secondName}`
          : ""

  let gameStatus = gameover ? (
    <>
      Game Over, player {<Cross value={winner} textual />} won in{" "}
      {Math.ceil(state.moveHistory.length / 2)} moves.
    </>
  ) : draw ? (
    <>Equality was reached after {moveCount} moves.</>
  ) : (
    <>
      It is <Cross value={turn} textual />
      's turn{maybeTheAiIsThinking}
    </>
  )

  return (
    <>
      <div>
        <button
          disabled={state.moveHistory.length === 0}
          title={`Undo ${undoCount} move${undoCount > 1 ? "s" : ""} (Ctrl+Z)`}
          onClick={actions.undo}
        >
          Undo last move
        </button>{" "}
        <button
          disabled={state.moveHistory.length === 0}
          title="Start a new game on an empty board"
          onClick={actions.newGame}
        >
          New game
        </button>
      </div>
      <div className="assist-buttons">
        {assistButtons.map(({ kind, text, pendingText, title }) => (
          <button
            key={kind}
            disabled={
              !view.isHumanTurn ||
              gameover ||
              draw ||
              view.isReplaying ||
              view.assistIsPending ||
              view.assist?.kind === kind
            }
            title={title}
            onClick={() => actions.requestAssist(kind)}
          >
            {view.assistIsPending && view.assist?.kind === kind
              ? pendingText
              : text}
          </button>
        ))}
      </div>
      {view.assistIsPending && view.assist?.kind === "plausible" && (
        <div className="assist-progress">
          {/* without a value, until the first move is checked: undetermined */}
          <progress
            aria-label="Moves checked"
            value={view.assistProgress?.done}
            max={view.assistProgress?.total || 1}
          />{" "}
          <span>
            {view.assistProgress
              ? `${view.assistProgress.phase === "verifying" ? "Verifying " : ""}${view.assistProgress.done}/${view.assistProgress.total}`
              : "Starting..."}
          </span>{" "}
          <button onClick={actions.cancelAssist}>Cancel</button>
        </div>
      )}
      {view.assist?.squares && view.assist.kind !== "hint" && (
        <p className="assist-text">{getAssistText(view).trim()}</p>
      )}
      <div>
        <button
          disabled={state.versus !== "aiAi"}
          title="Interrupt the AI-AI game"
          onClick={actions.stop}
        >
          Stop
        </button>
      </div>
      {(gameover || draw) &&
        !view.isReplaying &&
        state.modalClosedFor !== state.moveHistory && (
          <Modal className="game-status-modal" onClose={actions.closeModal}>
            {!gameover ? (
              <>
                Equality{equalityBetween} was reached after {moveCount} moves
              </>
            ) : state.versus === "humanHuman" ? (
              <>
                Player {<Cross value={winner} textual />} won in {moveCount}{" "}
                moves
              </>
            ) : state.versus === "aiAi" ? (
              <>
                {aiVsAiNamed ? (winner === 1 ? firstName : secondName) : "AI"}{" "}
                {<Cross value={winner} textual />} won in {moveCount} moves
              </>
            ) : (state.versus === "humanAi") === (turn === 2) ? (
              <>
                Victory!
                <br />
                You beat {engineName} after {moveCount} moves
              </>
            ) : (
              <>
                Defeat!
                <br />
                {engineName} beat you after {moveCount} moves
              </>
            )}
            <div>
              {/* focused, so Enter starts a new game */}
              <button
                className="modal-play-again"
                autoFocus
                onClick={actions.playAgain}
              >
                Play again
              </button>
            </div>
          </Modal>
        )}
      <p>
        {gameStatus}{" "}
        {gameover || draw ? (
          <button onClick={actions.playAgain}>Play again</button>
        ) : null}
      </p>
      <p style={{ color: "red" }}>{state.importError}</p>
      <p className="touch-help">
        Tap a square to see your stone there, tap it again to play.
      </p>
      <p className="shortcuts">
        Keyboard: <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, <kbd>[</kbd> <kbd>]</kbd>{" "}
        previous / next move, arrow keys to move on the board and in the move
        list,<kbd>Escape</kbd> to close the end of game message
      </p>
    </>
  )
}
