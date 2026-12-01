import React from "react"
import { GomokuGame } from "../../game/useGomokuGame"
import { Turn } from "../../type"
import { Cross } from "../Cross/Cross"
import { Modal } from "../Modal/Modal"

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
        </button>
      </div>
      <div>
        <button
          disabled={
            !view.isHumanTurn ||
            gameover ||
            draw ||
            view.isReplaying ||
            view.hintIsCurrent
          }
          title="Show the move the engine would play"
          onClick={actions.requestHint}
        >
          {view.hintIsPending ? "Thinking..." : "Hint"}
        </button>
      </div>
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
              <>Equality was reached after {moveCount} moves</>
            ) : state.versus === "humanHuman" ? (
              <>
                Player {<Cross value={winner} textual />} won in {moveCount}{" "}
                moves
              </>
            ) : state.versus === "aiAi" ? (
              <>
                AI {<Cross value={winner} textual />} won in {moveCount} moves
              </>
            ) : (state.versus === "humanAi") === (turn === 2) ? (
              <>
                Victory!
                <br />
                You won after {moveCount} moves
              </>
            ) : (
              <>
                Defeat!
                <br />
                You lost after {moveCount} moves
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
        previous / next move, arrow keys to move on the board, <kbd>Escape</kbd>{" "}
        to close the end of game message
      </p>
    </>
  )
}
