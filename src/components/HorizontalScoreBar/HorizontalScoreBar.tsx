import { default as React } from "react"
import "./HorizontalScoreBar.css"

export interface HorizontalScoreBarProps {
  /** between -1 (second player winning) and 1 (first player winning) */
  score: number
}

export function HorizontalScoreBar(prop: HorizontalScoreBarProps) {
  let { score } = prop
  if (Number.isNaN(score)) {
    return <></>
  }

  let firstShare = Math.round((score + 1) * 50)
  return (
    <div
      className="horizontalScoreBar"
      role="meter"
      aria-label="Position evaluation"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={score}
      title={`Position evaluation: ${firstShare}% for the first player, ${
        100 - firstShare
      }% for the second`}
    >
      <div className="first" style={{ width: `${firstShare}%` }}></div>
      <div className="second"></div>
    </div>
  )
}
