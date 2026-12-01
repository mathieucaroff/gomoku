import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test"
import { App, countStones, openPage, square, startApp } from "./app"

setDefaultTimeout(30_000)
let app: App
beforeAll(async () => {
  app = await startApp()
})
afterAll(() => app.stop())

test("the manifest makes the game installable", async () => {
  let { page, close } = await openPage(app)
  let manifest = await page.evaluate(async () => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!
    return (await fetch(link.href)).json()
  })
  expect(manifest.name).toBe("Gomoku")
  expect(manifest.display).toBe("standalone")
  let sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
  expect(sizes).toContain("192x192")
  expect(sizes).toContain("512x512")
  for (let icon of manifest.icons) {
    let response = await page.evaluate(
      (src) =>
        fetch(src).then((r) => [r.status, r.headers.get("content-type")]),
      icon.src,
    )
    expect(response).toEqual([200, "image/png"])
  }
  await close()
})

test("once visited, the game works offline, AI included", async () => {
  let { page, errors, close } = await openPage(app)
  // the service worker has cached the files, and controls the page
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await page.setOfflineMode(true)
  await page.goto(new URL("?engine=defensiveOne", app.url).href, {
    waitUntil: "load",
  })
  await page.waitForSelector("table.board")
  await page.click(square(9, 9))
  await page.waitForFunction(
    () => document.querySelectorAll("table.board .cross--2").length === 1,
    { timeout: 15_000 },
  )
  expect(await countStones(page)).toBe(2)
  await page.setOfflineMode(false)
  expect(errors).toEqual([])
  await close()
})
