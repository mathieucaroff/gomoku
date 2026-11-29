import { useEffect, useState } from "react"

const query = "(prefers-color-scheme: dark)"

/** Whether the system asks for a dark theme, kept up to date */
export function useSystemDark() {
  let [dark, setDark] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    let mediaQueryList = matchMedia(query)
    let handleChange = () => setDark(mediaQueryList.matches)
    mediaQueryList.addEventListener("change", handleChange)
    return () => mediaQueryList.removeEventListener("change", handleChange)
  }, [])
  return dark
}
