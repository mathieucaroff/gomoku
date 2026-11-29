import React, { useState } from "react"
import { Position } from "../../type"

export type CrossProp = {
  position?: { x: number; y: number }
  value: 0 | 1 | 2
  onClick?: (position: Position) => () => void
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
    onClick,
    onKeyDown,
  } = props
  if (textual) {
    // a stone shown in a sentence: not interactive
    return (
      <span
        role="img"
        aria-label={["empty", "first player", "second player"][value]}
        className={`cross cross--${value} cross--textual ${className ?? ""}`}
      />
    )
  }
  return (
    <button
      disabled={disabled}
      aria-disabled={!playable || undefined}
      className={`cross cross--${value} ${className ?? ""}`}
      onClick={position && onClick?.(position)}
      onKeyDown={position && onKeyDown?.(position)}
    >
      {value === 0 ? "+" : label}
    </button>
  )
}
