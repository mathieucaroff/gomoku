import { default as React, ReactNode, useEffect, useState } from "react"

export interface ExportButtonProps {
  targetObject: Record<string, any>
  propertyNameArray: string[]
  text?: ReactNode
  transform?: Record<string, (value: any) => string>
}

/** How long the confirmation stays, in milliseconds */
const CONFIRMATION_DURATION = 2500

/**
 * Put the properties in the URL of the page, then copy it to the clipboard,
 * with a short confirmation
 */
export function UrlExportButton(props: ExportButtonProps) {
  let [confirmation, setConfirmation] = useState("")
  useEffect(() => {
    if (!confirmation) {
      return
    }
    let timeout = setTimeout(() => setConfirmation(""), CONFIRMATION_DURATION)
    return () => clearTimeout(timeout)
  }, [confirmation])

  let exportUrl = async () => {
    let url = new URL(location.href)
    for (let name of props.propertyNameArray) {
      let value = props.targetObject[name]
      value = props?.transform?.[name]?.(value) ?? value
      if (value === undefined) {
        url.searchParams.delete(name)
        continue
      }
      if (typeof value === "boolean") {
        value = +value
      }
      if (typeof value === "number") {
        value = String(value)
      }
      url.searchParams.set(name, value)
    }
    history.pushState(null, "", url.href)
    try {
      // unavailable outside of https, and may be refused
      await navigator.clipboard.writeText(url.href)
      setConfirmation("Link copied")
    } catch {
      setConfirmation("Link in the address bar")
    }
  }

  return (
    <>
      <button onClick={exportUrl}>{props.text ?? "Copy link"}</button>{" "}
      <span className="copy-confirmation" role="status">
        {confirmation}
      </span>
    </>
  )
}
