import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  root: "src",
  // Relative asset URLs, so the build works from any sub-path
  base: "./",
  // Served at the root as is, in dev and in the build: index.html refers to
  // the icons as /gomoku-32x32.png and so on
  publicDir: "../asset/icon",
  plugins: [react()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
})
