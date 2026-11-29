import React from "react"
import { Position } from "../../type"
import { STONE_NAME } from "../../utils"

export type CrossProp = {
  position?: { x: number; y: number }
  value: 0 | 1 | 2
  onClick?: (
    position: Position,
  ) => (event: React.MouseEvent<HTMLButtonElement>) => void
  onKeyDown?: (
    position: Position,
  ) => (event: React.KeyboardEvent<HTMLButtonElement>) => void
  disabled?: boolean
  /** false when clicking does nothing; unlike disabled, keeps it focusable */
  playable?: boolean
  className?: string
  textual?: boolean
  /** text shown on a stone, such as its move number */
  label?: React.ReactNode
  /** what screen readers say for the square, e.g. "H8, empty" */
  ariaLabel?: string
}

export function Cross(props: CrossProp): React.ReactElement {
  let {
    className,
    position,
    value,
    disabled,
    playable = true,
    textual,
    label,
    ariaLabel,
    onClick,
    onKeyDown,
  } = props
  if (textual) {
    // a stone shown in a sentence: not interactive
    return (
      <span
        role="img"
        aria-label={STONE_NAME[value]}
        className={`cross cross--${value} cross--textual ${className ?? ""}`}
      />
    )
  }
  return (
    <button
      disabled={disabled}
      aria-disabled={!playable || undefined}
      aria-label={ariaLabel}
      className={`cross cross--${value} ${className ?? ""}`}
      onClick={position && onClick?.(position)}
      onKeyDown={position && onKeyDown?.(position)}
    >
      {value === 0 ? "+" : label}
    </button>
  )
}
