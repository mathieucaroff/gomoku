// Makes the game work offline. The build (see serviceWorkerPlugin.ts) puts
// before this script:
// - PRECACHE, the files of the build, relative to this script
// - VERSION, which changes when one of the files changes, so that a new
//   version of the game installs this script again
/* global PRECACHE, VERSION */

const CACHE = `gomoku-${VERSION}`

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

// remove the files of the previous versions
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("gomoku-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  let request = event.request
  if (
    request.method !== "GET" ||
    new URL(request.url).origin !== location.origin
  ) {
    return
  }
  if (request.mode === "navigate") {
    // the page from the network, to get the latest version, or from the
    // cache when offline, whatever the URL parameters
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .match(request, { ignoreSearch: true })
          .then((response) => response ?? caches.match("./")),
      ),
    )
    return
  }
  // the other files have their content hash in their name, or rarely change
  event.respondWith(
    caches
      .match(request, { ignoreSearch: true })
      .then((response) => response ?? fetch(request)),
  )
})
