import { indirectResolve, InfoObject } from "./indirectResolver"

export let ensureSpacelessURL = (location: Location) => {
  let spaceLessURL = location.href.replace(/ |%20/g, "")

  if (location.href !== spaceLessURL) {
    location.replace(spaceLessURL)
  }
}

export let resolveSearch = <T>(
  location: Location,
  defaultConfig: InfoObject<T>,
) => {
  let infoObject = { ...defaultConfig }

  let search = new URLSearchParams(location.search)

  ;[...search.entries()].forEach(([key, value]: [string, any]) => {
    if (value === "") {
      value = true
    } else if (!isNaN(value)) {
      value = +value
    }
    ;(infoObject as any)[key] = () => value
  })

  return indirectResolve<T>(infoObject)
}
