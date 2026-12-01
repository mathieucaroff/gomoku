import {
  afterAll,
  beforeAll,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import {
  App,
  clickButton,
  countStones,
  openPage,
  selectOption,
  startApp,
} from "./app"

setDefaultTimeout(30_000)
let app: App
beforeAll(async () => {
  app = await startApp()
})
afterAll(() => app.stop())

const game = "?versus=humanHuman&game=J10_K10+J11_K11+J12"

describe("replay", () => {
  test("the buttons show earlier positions without changing the game", async () => {
    let { page, close } = await openPage(app, game)
    await page.click('button[title^="Previous move"]')
    expect(await countStones(page)).toBe(4)
    let label = await page.$eval(".replay", (e) => e.textContent)
    expect(label).toContain("move 4 of 5")
    await page.click('button[title="First position"]')
    expect(await countStones(page)).toBe(0)
    await page.click('button[title="Current position"]')
    expect(await countStones(page)).toBe(5)
    await close()
  })

  test("clicking a move of the history shows its position", async () => {
    let { page, close } = await openPage(app, game)
    let moves = await page.$$("button.history-move")
    expect(moves.length).toBe(5)
    await moves[1].click()
    expect(await countStones(page)).toBe(2)
    let shown = await page.$$eval("td.history-shown", (list) =>
      list.map((e) => e.textContent?.trim()),
    )
    expect(shown).toEqual(["K10"])
    await moves[4].click()
    expect(await countStones(page)).toBe(5)
    expect(await page.$("td.history-shown")).toBeNull()
    await close()
  })
})

describe("keyboard shortcuts", () => {
  test("[ and ] show the previous and next move", async () => {
    let { page, close } = await openPage(app, game)
    await page.click(".info p")
    await page.keyboard.press("BracketLeft")
    expect(await countStones(page)).toBe(4)
    await page.keyboard.press("BracketLeft")
    await page.keyboard.press("BracketRight")
    expect(await countStones(page)).toBe(4)
    // AltGr+5 on an AZERTY keyboard: the key "[" with Ctrl and Alt
    await page.evaluate(() =>
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "[",
          ctrlKey: true,
          altKey: true,
          bubbles: true,
        }),
      ),
    )
    expect(await countStones(page)).toBe(3)
    await close()
  })

  test("Ctrl+Z undoes, except in the text box", async () => {
    let { page, close } = await openPage(app, game)
    await page.click(".info p")
    await page.keyboard.down("Control")
    await page.keyboard.press("KeyZ")
    await page.keyboard.up("Control")
    expect(await countStones(page)).toBe(4)
    await page.focus("textarea")
    await page.keyboard.down("Control")
    await page.keyboard.press("KeyZ")
    await page.keyboard.up("Control")
    expect(await countStones(page)).toBe(4)
    await close()
  })
})

describe("game link", () => {
  test("is copied and put in the address bar, with the board size", async () => {
    let { page, close } = await openPage(
      app,
      "?size=13&versus=humanHuman&game=A1",
    )
    await page
      .browserContext()
      .overridePermissions(new URL(app.url).origin, [
        "clipboard-read",
        "clipboard-write",
        "clipboard-sanitized-write",
      ])
    await clickButton(page, "Copy game link")
    await page.waitForFunction(() =>
      document.body.textContent?.includes("Link copied"),
    )
    // read in the page: page.url() follows history.pushState asynchronously
    let href = await page.evaluate(() => location.href)
    let url = new URL(href)
    expect(url.searchParams.get("size")).toBe("13")
    expect(url.searchParams.get("game")).toBe("A1_")
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(href)
    await close()
  })

  test("is still in the address bar when the clipboard is refused", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman&game=A1")
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("denied"))
    })
    await clickButton(page, "Copy game link")
    await page.waitForFunction(() =>
      document.body.textContent?.includes("Link in the address bar"),
    )
    let url = new URL(await page.evaluate(() => location.href))
    expect(url.searchParams.get("game")).toBe("A1_")
    await close()
  })
})

describe("theme", () => {
  test("follows the system theme by default", async () => {
    let { page, close } = await openPage(app, "", { colorScheme: "dark" })
    expect(await page.$("html.dark")).not.toBeNull()
    await close()
  })

  test("the dark URL parameter overrides the system", async () => {
    let dark = await openPage(app, "?dark", { colorScheme: "light" })
    expect(await dark.page.$("html.dark")).not.toBeNull()
    await dark.close()
    let light = await openPage(app, "?dark=0", { colorScheme: "dark" })
    expect(await light.page.$("html.dark")).toBeNull()
    await light.close()
  })

  test("the chosen theme is saved, but not a URL parameter", async () => {
    let { page, close } = await openPage(app)
    await selectOption(page, "dark")
    await page.reload({ waitUntil: "networkidle0" })
    expect(await page.$("html.dark")).not.toBeNull()
    await page.goto(new URL("?dark=0", app.url).href, {
      waitUntil: "networkidle0",
    })
    expect(await page.$("html.dark")).toBeNull()
    await page.goto(app.url, { waitUntil: "networkidle0" })
    expect(await page.$("html.dark")).not.toBeNull()
    await close()
  })
})

describe("browser parts of the theme", () => {
  test("color-scheme and theme-color follow the theme, not the system", async () => {
    let { page, close } = await openPage(app, "?dark=1", {
      colorScheme: "light",
    })
    let read = () =>
      page.evaluate(() => ({
        colorScheme: getComputedStyle(document.documentElement).colorScheme,
        themeColor: document
          .querySelector('meta[name="theme-color"]')
          ?.getAttribute("content"),
      }))
    expect(await read()).toEqual({ colorScheme: "dark", themeColor: "#181a1b" })
    await selectOption(page, "light")
    expect(await read()).toEqual({
      colorScheme: "light",
      themeColor: "#ffffff",
    })
    await close()
  })
})

describe("invalid URL parameters", () => {
  for (let query of [
    "?engine=foo",
    "?versus=bar",
    "?secondEngine=zzz",
    "?game=",
    "?game",
    "?playerColors",
    "?highlightColors=nothex",
    "?maximumThinkingTime=-1",
    "?size=abc",
  ]) {
    test(`${query} is ignored`, async () => {
      let { page, errors, close } = await openPage(app, query)
      expect(await page.$("table.board")).not.toBeNull()
      expect(errors).toEqual([])
      await close()
    })
  }
})
