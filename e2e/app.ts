// Starts the production build and a browser for the end-to-end tests.
// Run `bun run test:e2e`, which builds the app first.

import { existsSync } from "node:fs"
import puppeteer, { Browser, KnownDevices, Page } from "puppeteer-core"
import { preview, PreviewServer } from "vite"

/** Chrome, Chromium or Edge, installed on the machine */
function findBrowser() {
  let candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ]
  let found = candidates.find((path) => path && existsSync(path))
  if (!found) {
    throw new Error(
      "No Chrome, Chromium or Edge found: set CHROME_PATH to its executable",
    )
  }
  return found
}

export interface App {
  url: string
  browser: Browser
  stop: () => Promise<void>
}

export async function startApp(): Promise<App> {
  if (!existsSync("dist/index.html")) {
    throw new Error("No build found: run `bun run build` first")
  }
  let server: PreviewServer = await preview({
    // Loading vite.config.ts writes a temporary file, which the test files,
    // starting together, would share: give the preview its settings instead
    configFile: false,
    root: "src",
    base: "./",
    build: { outDir: "../dist" },
    logLevel: "silent",
    preview: { port: 4173, strictPort: false },
  })
  let url = server.resolvedUrls!.local[0]
  let browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: true,
    // the Chrome sandbox is not available on the Linux CI runners
    args: process.env.CI ? ["--no-sandbox"] : [],
  })
  return {
    url,
    browser,
    stop: async () => {
      await browser.close()
      await server.close()
    },
  }
}

export interface OpenOptions {
  colorScheme?: "light" | "dark"
  /** emulate a phone, with a touch screen */
  phone?: boolean
}

/**
 * Open the app in a new browser context, with empty storage
 *
 * @param path the path and query, such as "?versus=humanHuman"
 */
export async function openPage(
  app: App,
  path = "",
  { colorScheme = "light", phone = false }: OpenOptions = {},
) {
  let context = await app.browser.createBrowserContext()
  let page = await context.newPage()
  // errors, and resources that fail to load
  let errors: string[] = []
  page.on("pageerror", (error) => errors.push(String(error)))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("dialog", (dialog) => dialog.accept())
  if (phone) {
    await page.emulate(KnownDevices["iPhone 13"])
  } else {
    await page.setViewport({ width: 1400, height: 1000 })
  }
  await page.emulateMediaFeatures([
    { name: "prefers-color-scheme", value: colorScheme },
  ])
  await page.goto(new URL(path, app.url).href, { waitUntil: "networkidle0" })
  return { page, errors, close: () => context.close() }
}

/** The CSS selector of a square of the board, from 0-based coordinates */
export function square(x: number, y: number) {
  return `table.board tbody tr:nth-of-type(${y + 1}) td:nth-of-type(${x + 1}) button`
}

export async function countStones(page: Page, color?: 1 | 2) {
  let selector = color
    ? `table.board .cross--${color}`
    : "table.board .cross--1, table.board .cross--2"
  return page.$$eval(selector, (list) => list.length)
}

/** The number of rows of the board, without the coordinate header rows */
export async function boardRows(page: Page) {
  return page.$$eval("table.board tbody tr", (rows) => rows.length - 1)
}

export async function clickButton(page: Page, text: string) {
  for (let button of await page.$$("button")) {
    if ((await button.evaluate((e) => e.textContent?.trim())) === text) {
      return button.click()
    }
  }
  throw new Error(`No button "${text}"`)
}

export async function selectOption(page: Page, value: string) {
  for (let select of await page.$$("select")) {
    let hasOption = await select.evaluate(
      (e, value) =>
        [...(e as HTMLSelectElement).options].some((o) => o.value === value),
      value,
    )
    if (hasOption) {
      return select.select(value)
    }
  }
  throw new Error(`No select with the option "${value}"`)
}
