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
  boardRows,
  clickButton,
  countStones,
  openPage,
  selectOption,
  square,
  startApp,
} from "./app"

setDefaultTimeout(30_000)
let app: App
beforeAll(async () => {
  app = await startApp()
})
afterAll(() => app.stop())

describe("playing against the AI", () => {
  test("the AI answers a move, while saying it is thinking", async () => {
    let { page, errors, close } = await openPage(app, "?engine=pvsTwo")
    expect(await boardRows(page)).toBe(19)
    await page.click(square(9, 9))
    await page.waitForFunction(() =>
      document.querySelector(".info")?.textContent?.includes("thinking"),
    )
    await page.waitForFunction(
      () => document.querySelectorAll("table.board .cross--2").length === 1,
      { timeout: 15_000 },
    )
    expect(await countStones(page)).toBe(2)
    expect(errors).toEqual([])
    await close()
  })

  // the preview of the stone about to be placed
  let previewStyle = (page: import("puppeteer-core").Page, selector: string) =>
    page.$eval(selector, (e) => {
      let s = getComputedStyle(e)
      return { background: s.backgroundColor, opacity: s.opacity }
    })
  const preview = { background: "rgb(0, 0, 0)", opacity: "0.5" }
  const noPreview = { background: "rgb(153, 102, 85)", opacity: "1" }

  test("hovering a square previews the stone, if the device can hover", async () => {
    let { page, close } = await openPage(app)
    // Devices that cannot hover, like the headless Chrome of the Linux CI,
    // get no hover preview, since :hover would stick to the last tapped
    // square. Chrome cannot be made to emulate a hover device.
    let canHover = await page.evaluate(
      () => matchMedia("(hover: hover)").matches,
    )
    await page.hover(square(3, 3))
    expect(await previewStyle(page, square(3, 3))).toEqual(
      canHover ? preview : noPreview,
    )
    await close()
  })

  test("moving on the board with the keyboard previews the stone", async () => {
    let { page, close } = await openPage(app)
    await page.focus(square(3, 3))
    await page.keyboard.press("ArrowRight")
    expect(await previewStyle(page, square(4, 3))).toEqual(preview)
    await close()
  })

  test("the hint marks the move the engine suggests", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman&game=J10_K11")
    await clickButton(page, "Hint")
    await page.waitForSelector("table.board .cross--hint")
    expect((await page.$$("table.board .cross--hint")).length).toBe(1)
    await close()
  })

  // white has an open three, F8 G8 H8: black must play E8 or I8
  const openThree = "?size=15&versus=humanHuman&game=C3_F8+M12_G8+C12_H8"
  // black has an open four, E8 to H8, and white a four, A1 to A4: black
  // wins at D8 or I8, or blocks at A5 and wins next; any other move loses
  const fours = "?size=15&versus=humanHuman&game=E8_A1+F8_A2+G8_A3+H8_A4"
  let marked = (page: import("puppeteer-core").Page, kind: string) =>
    page.$$eval(`table.board .cross--${kind}`, (list) =>
      list.map((e) => e.getAttribute("aria-label")!.split(",")[0]).sort(),
    )

  test("the half hint marks the two best moves of Master", async () => {
    let { page, errors, close } = await openPage(app, openThree)
    await clickButton(page, "Half hint")
    await page.waitForSelector(".assist-text", { timeout: 15_000 })
    expect(await marked(page, "hint")).toEqual(["E8", "I8"])
    expect(errors).toEqual([])
    await close()
  })

  test("Plausible marks the moves after which Master finds no win", async () => {
    let { page, errors, close } = await openPage(app, fours)
    await clickButton(page, "Plausible")
    await page.waitForSelector(".assist-text", { timeout: 60_000 })
    expect(await marked(page, "plausible")).toEqual(["A5", "D8", "I8"])
    let text = await page.$eval(".assist-text", (e) => e.textContent)
    expect(text).toBe("Plausible moves: A5, D8, I8.")
    expect(await page.$(".assist-progress")).toBeNull()
    // gone once a move is played
    await page.click(square(0, 4))
    expect(await marked(page, "plausible")).toEqual([])
    expect(errors).toEqual([])
    await close()
  })

  test("Plausible remembers its results until the page is reloaded", async () => {
    let { page, errors, close } = await openPage(app, fours + "&verbose")
    let computations = 0
    page.on("console", (message) => {
      if (message.text().includes("plausible moves of")) computations++
    })
    let showPlausible = async () => {
      await clickButton(page, "Plausible")
      await page.waitForSelector(".assist-text", { timeout: 60_000 })
    }
    await showPlausible()
    expect(computations).toBe(1)
    // another position, then back: nothing shown before asking again
    await page.click(square(0, 4))
    await page.keyboard.down("Control")
    await page.keyboard.press("KeyZ")
    await page.keyboard.up("Control")
    expect(await marked(page, "plausible")).toEqual([])
    await showPlausible()
    expect(await marked(page, "plausible")).toEqual(["A5", "D8", "I8"])
    expect(computations).toBe(1)
    // forgotten with the page
    await page.reload({ waitUntil: "networkidle0" })
    expect(await marked(page, "plausible")).toEqual([])
    await showPlausible()
    expect(computations).toBe(2)
    expect(errors).toEqual([])
    await close()
  })

  test("Plausible shows its progress, and can be cancelled", async () => {
    // a quiet position: every move takes Master's whole thinking time
    let { page, errors, close } = await openPage(
      app,
      "?size=15&versus=humanHuman&game=H8_I9+H10_J8+G9_G10",
    )
    await clickButton(page, "Plausible")
    await page.waitForFunction(() =>
      /^\d+\/\d+$/.test(
        document.querySelector(".assist-progress span")?.textContent ?? "",
      ),
    )
    let [done, total] = (await page.$eval(
      ".assist-progress span",
      (e) => e.textContent!,
    ))!
      .split("/")
      .map(Number)
    // the squares far from the stones are checked as one
    expect(total).toBeLessThan(15 * 15 - 6)
    expect(done).toBeLessThan(total)
    await clickButton(page, "Cancel")
    expect(await page.$(".assist-progress")).toBeNull()
    expect(await page.$(".assist-text")).toBeNull()
    expect(errors).toEqual([])
    await close()
  })

  test("the game is saved and resumed", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman")
    await page.click(square(9, 9))
    await page.click(square(10, 10))
    await page.reload({ waitUntil: "networkidle0" })
    expect(await countStones(page)).toBe(2)
    await close()
  })

  test("changing the board size starts a new game", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman")
    await page.click(square(9, 9))
    await selectOption(page, "13")
    expect(await boardRows(page)).toBe(13)
    expect(await countStones(page)).toBe(0)
    await close()
  })

  test("AI vs AI plays on a 5x5 board", async () => {
    let { page, errors, close } = await openPage(app, "?size=5&versus=aiAi")
    expect(await boardRows(page)).toBe(5)
    await page.waitForFunction(
      () =>
        document.querySelectorAll(
          "table.board .cross--1, table.board .cross--2",
        ).length >= 4,
    )
    expect(errors).toEqual([])
    await close()
  })

  test("the master engine answers within 3 seconds, with its helpers", async () => {
    let { page, errors, close } = await openPage(
      app,
      "?engine=master&verbose&size=15",
    )
    let logs: string[] = []
    page.on("console", (message) => logs.push(message.text()))
    // squares near the center, the first empty one is played
    let tries = [
      [7, 7],
      [8, 8],
      [6, 8],
      [8, 6],
      [6, 6],
      [7, 9],
      [9, 7],
    ]
    for (let move = 1; move <= 4; move++) {
      let [x, y] = [-1, -1]
      for (let [tx, ty] of tries) {
        let empty = await page.$eval(square(tx, ty), (e) =>
          e.classList.contains("cross--0"),
        )
        if (empty) {
          ;[x, y] = [tx, ty]
          break
        }
      }
      let start = Date.now()
      await page.click(square(x, y))
      await page.waitForFunction(
        (count) =>
          document.querySelectorAll("table.board .cross--2").length === count,
        { timeout: 10_000 },
        move,
      )
      expect(Date.now() - start).toBeLessThan(3_000)
    }
    expect(errors).toEqual([])
    expect(logs.some((log) => log.startsWith("[master]"))).toBe(true)
    // searched by the helpers, unless the device has too few cores
    let cores = await page.evaluate(() => navigator.hardwareConcurrency)
    if (cores >= 3) {
      expect(logs.some((log) => log.includes("helpers unavailable"))).toBe(
        false,
      )
    }
    await close()
  })
})

describe("the end of the game", () => {
  const won = "?versus=humanHuman&game=A1_A2+B1_B2+C1_C2+D1_D2+E1"

  test("the message names the AI engine", async () => {
    let modalText = async (search: string) => {
      let { page, close } = await openPage(app, search)
      let text = await page.$eval(".game-status-modal", (e) => e.textContent)
      await close()
      return text
    }
    let game = "game=A1_A2+B1_B2+C1_C2+D1_D2+E1"
    expect(await modalText(`?versus=humanAi&engine=pvsTwo&${game}`)).toContain(
      "You beat PVS-two",
    )
    expect(await modalText(`?versus=aiHuman&engine=master&${game}`)).toContain(
      "Master beat you",
    )
    expect(
      await modalText(
        `?versus=aiAi&engine=basicOne&secondEngine=master&${game}`,
      ),
    ).toMatch(/\bOne\s+won/)
    // the same engine on both sides: not named
    expect(
      await modalText(`?versus=aiAi&engine=master&secondEngine=same&${game}`),
    ).toMatch(/\bAI\s+won/)
  })

  test("highlights the winning five and fills the score bar", async () => {
    let { page, close } = await openPage(app, won)
    expect((await page.$$("table.board .cross--winning")).length).toBe(5)
    expect(await page.$(".game-status-modal")).not.toBeNull()
    let width = await page.$eval(
      ".horizontalScoreBar .first",
      (e) => (e as HTMLElement).style.width,
    )
    expect(width).toBe("100%")
    await close()
  })

  test("the modal closes with its button or Escape", async () => {
    let { page, close } = await openPage(app, won)
    await page.click(".modal-close")
    expect(await page.$(".game-status-modal")).toBeNull()
    await page.reload({ waitUntil: "networkidle0" })
    expect(await page.$(".game-status-modal")).not.toBeNull()
    await page.keyboard.press("Escape")
    expect(await page.$(".game-status-modal")).toBeNull()
    await close()
  })

  test("the modal starts a new game with Play again, focused for Enter", async () => {
    let { page, close } = await openPage(app, won)
    let focused = await page.evaluate(() => document.activeElement?.className)
    expect(focused).toBe("modal-play-again")
    await page.keyboard.press("Enter")
    expect(await page.$(".game-status-modal")).toBeNull()
    expect(await countStones(page)).toBe(0)
    await close()
  })

  test("New game empties the board of a game in progress", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman&game=J10_K11")
    expect(await countStones(page)).toBe(2)
    await clickButton(page, "New game")
    expect(await countStones(page)).toBe(0)
    await close()
  })
})

describe("replay", () => {
  test("Continue from here drops the moves after the shown position", async () => {
    let { page, close } = await openPage(
      app,
      "?versus=humanHuman&game=J10_K11+J11",
    )
    await page.click('button[aria-label="Previous move"]')
    await clickButton(page, "Continue from here")
    expect(await countStones(page)).toBe(2)
    expect(await page.$(".history-shown")).toBeNull()
    expect((await page.$$(".history-move")).length).toBe(2)
    await close()
  })

  test("the arrow keys move through the move list, showing each move", async () => {
    let { page, close } = await openPage(
      app,
      "?versus=humanHuman&game=J10_K11+J11_K10",
    )
    let shownIndex = () =>
      page.$eval(".history-shown button", (e) =>
        e.getAttribute("data-move-index"),
      )
    let focusedIndex = () =>
      page.evaluate(() =>
        document.activeElement?.getAttribute("data-move-index"),
      )
    await page.focus('[data-move-index="0"]')
    await page.keyboard.press("ArrowRight")
    expect(await shownIndex()).toBe("1")
    expect(await focusedIndex()).toBe("1")
    await page.keyboard.press("ArrowDown")
    expect(await focusedIndex()).toBe("3")
    expect(await page.$(".history-shown")).toBeNull() // the live position
    await page.keyboard.press("ArrowLeft")
    expect(await shownIndex()).toBe("2")
    await page.keyboard.press("ArrowUp")
    expect(await shownIndex()).toBe("0")
    await close()
  })
})

describe("move numbers", () => {
  test("show on the stones when checked, and are remembered", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman&game=J10_K11")
    await page.click("input[type=checkbox]")
    let labels = await page.$$eval(
      "table.board .cross--1, table.board .cross--2",
      (list) => list.map((e) => e.textContent),
    )
    expect(labels.sort()).toEqual(["1", "2"])
    await page.reload({ waitUntil: "networkidle0" })
    expect(
      await page.$eval(
        "input[type=checkbox]",
        (e) => (e as HTMLInputElement).checked,
      ),
    ).toBe(true)
    await close()
  })
})

describe("screen readers", () => {
  test("squares are labelled and moves announced", async () => {
    let { page, close } = await openPage(
      app,
      "?versus=humanHuman&game=J10_K11+J11",
    )
    let label = (x: number, y: number) =>
      page.$eval(square(x, y), (e) => e.getAttribute("aria-label"))
    expect(await label(0, 0)).toBe("A1, empty")
    expect(await label(9, 10)).toBe("J11, black, move 3, last move")
    let status = await page.$eval('[role="status"]', (e) => e.textContent)
    expect(status).toBe("Move 3: black at J11.")
    await close()
  })
})

describe("form controls", () => {
  test("all have a name for screen readers", async () => {
    let { page, close } = await openPage(app, "?versus=humanHuman&game=J10")
    let snapshot = await page.accessibility.snapshot({ interestingOnly: true })
    let controls: { role: string; name?: string }[] = []
    let walk = (node: any) => {
      if (["combobox", "textbox", "checkbox"].includes(node.role)) {
        controls.push({ role: node.role, name: node.name })
      }
      node.children?.forEach(walk)
    }
    walk(snapshot)
    let names = controls.map(({ role, name }) => `${role}: ${name ?? ""}`)
    expect(names).toEqual([
      "combobox: Game mode:",
      "combobox: Engine:",
      "combobox: Second Engine:",
      "combobox: Board size:",
      "checkbox: Move numbers",
      "combobox: Score bar:",
      "combobox: Theme:",
      "textbox: Moves of the game, to edit and import",
    ])
    let replayNames = await page.$$eval(".replay button", (list) =>
      list.map((e) => e.getAttribute("aria-label")),
    )
    expect(replayNames).toEqual([
      "First position",
      "Previous move",
      "Next move",
      "Current position",
    ])
    await close()
  })
})

describe("score bar setting", () => {
  let barVisibility = (page: import("puppeteer-core").Page) =>
    page.evaluate(() => {
      let bar = document.querySelector(".horizontalScoreBar")
      return bar ? getComputedStyle(bar).visibility : "absent"
    })
  let boardTop = (page: import("puppeteer-core").Page) =>
    page.$eval(square(0, 0), (e) => e.getBoundingClientRect().top)

  test("Hidden removes the bar, and is remembered", async () => {
    let { page, close } = await openPage(app)
    expect(await barVisibility(page)).toBe("visible")
    await selectOption(page, "hidden")
    expect(await barVisibility(page)).toBe("absent")
    await page.reload({ waitUntil: "networkidle0" })
    expect(await barVisibility(page)).toBe("absent")
    await close()
  })

  test("Smart hides it while a human plays, without moving the board", async () => {
    let { page, close } = await openPage(app, "?engine=pvsTwo")
    let top = await boardTop(page)
    await selectOption(page, "smart")
    expect(await barVisibility(page)).toBe("hidden")
    expect(await boardTop(page)).toBe(top)
    // still hidden while the AI thinks, and once it has played
    await page.click(square(9, 9))
    expect(await barVisibility(page)).toBe("hidden")
    await page.waitForFunction(
      () => document.querySelectorAll("table.board .cross--2").length === 1,
      { timeout: 15_000 },
    )
    expect(await barVisibility(page)).toBe("hidden")
    // shown when replaying
    await page.click('button[title^="Previous move"]')
    expect(await barVisibility(page)).toBe("visible")
    await close()
  })

  test("Smart shows it once the game is over, and between two AIs", async () => {
    let over = await openPage(
      app,
      "?scoreBar=smart&versus=humanHuman&game=A1_A2+B1_B2+C1_C2+D1_D2+E1",
    )
    expect(await barVisibility(over.page)).toBe("visible")
    await over.close()
    let aiAi = await openPage(app, "?scoreBar=smart&versus=aiAi")
    expect(await barVisibility(aiAi.page)).toBe("visible")
    await aiAi.close()
  })

  test("the scoreBar URL parameter sets the mode", async () => {
    let { page, close } = await openPage(app, "?scoreBar=hidden")
    expect(await barVisibility(page)).toBe("absent")
    await close()
  })
})
