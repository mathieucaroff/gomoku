import React, { useEffect } from "react"
import "./Modal.css"

export function Modal(props: {
  className?: string
  children?: React.ReactNode
  /** when given, the modal shows a close button and closes on Escape */
  onClose?: () => void
}) {
  let { className = "", onClose } = props
  useEffect(() => {
    if (!onClose) {
      return
    }
    let handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [onClose])
  return (
    <div className={`modal ${className}`} role="dialog">
      {onClose && (
        <button
          className="modal-close"
          title="Close (Escape)"
          onClick={onClose}
        >
          ×
        </button>
      )}
      {props.children}
    </div>
  )
}
