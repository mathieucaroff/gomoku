import {
  afterAll,
  beforeAll,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { App, countStones, openPage, square, startApp } from "./app"

setDefaultTimeout(30_000)
let app: App
beforeAll(async () => {
  app = await startApp()
})
afterAll(() => app.stop())

describe("on a phone", () => {
  test("the title, the board and the controls fit the width, in order", async () => {
    let { page, close } = await openPage(app, "", { phone: true })
    let layout = await page.evaluate(() => {
      let box = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect()
      return {
        viewport: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        board: box("table.board").toJSON(),
        title: box("h1").toJSON(),
        controls: box("select").toJSON(),
      }
    })
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.viewport)
    expect(layout.board.left).toBeGreaterThanOrEqual(0)
    expect(layout.board.right).toBeLessThanOrEqual(layout.viewport)
    expect(layout.title.bottom).toBeLessThanOrEqual(layout.board.top)
    expect(layout.controls.top).toBeGreaterThanOrEqual(layout.board.bottom)
    await close()
  })

  test("the touch help replaces the keyboard shortcuts", async () => {
    let { page, close } = await openPage(app, "", { phone: true })
    let display = (selector: string) =>
      page.$eval(selector, (e) => getComputedStyle(e).display)
    expect(await display(".touch-help")).not.toBe("none")
    expect(await display(".shortcuts")).toBe("none")
    await close()
  })

  test("a first tap previews the stone, a second tap plays it", async () => {
    let { page, close } = await openPage(app, "", { phone: true })
    await page.tap(square(9, 9))
    expect(await countStones(page)).toBe(0)
    expect(await page.$(".cross--pending")).not.toBeNull()
    await page.tap(square(10, 9))
    let pendingLabel = await page.$eval(".cross--pending", (e) =>
      e.getAttribute("aria-label"),
    )
    expect(pendingLabel).toStartWith("K10")
    await page.tap(square(10, 9))
    expect(await countStones(page, 1)).toBe(1)
    expect(await page.$(".cross--pending")).toBeNull()
    await close()
  })
})

describe("on a computer", () => {
  test("a click or the keyboard plays at once", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman")
    await page.click(square(3, 3))
    expect(await countStones(page, 1)).toBe(1)
    await page.focus(square(5, 5))
    await page.keyboard.press("Enter")
    expect(await countStones(page, 2)).toBe(1)
    await close()
  })
})
