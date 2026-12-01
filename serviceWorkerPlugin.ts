import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { Plugin } from "vite"

/**
 * Add sw.js to the build: src/serviceWorker.js, preceded by the list of the
 * files to cache for offline use, and a version that changes with them
 *
 * @param publicDir the folder of the files copied as is in the build
 */
export function serviceWorker(publicDir: string): Plugin {
  return {
    name: "gomoku-service-worker",
    apply: "build",
    // after the plugin of Vite which adds index.html to the bundle
    enforce: "post",
    generateBundle(_options, bundle) {
      let hash = createHash("sha256")
      let fileArray: string[] = []
      for (let [fileName, output] of Object.entries(bundle)) {
        if (fileName.endsWith(".map")) {
          continue
        }
        // the page, cached as the root of the site
        fileArray.push(fileName === "index.html" ? "./" : fileName)
        hash.update(fileName)
        hash.update(output.type === "chunk" ? output.code : output.source)
      }
      for (let fileName of readdirSync(publicDir)) {
        fileArray.push(fileName)
        hash.update(fileName)
        hash.update(readFileSync(join(publicDir, fileName)))
      }
      let worker = readFileSync(
        new URL("src/serviceWorker.js", import.meta.url),
      )
      hash.update(worker)
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: [
          `const PRECACHE = ${JSON.stringify(fileArray.sort())}`,
          `const VERSION = "${hash.digest("hex").slice(0, 12)}"`,
          worker.toString(),
        ].join("\n"),
      })
    },
  }
}
