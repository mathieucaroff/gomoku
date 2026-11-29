import type { AiRequest, AiResponse } from "./ai.worker"

/**
 * Compute a move in a Web Worker, so that the page stays responsive.
 *
 * @returns a function that cancels the computation; onResponse is then never
 *          called
 */
export function requestAiMove(
  request: AiRequest,
  onResponse: (response: AiResponse) => void,
) {
  let worker = new Worker(new URL("./ai.worker.ts", import.meta.url), {
    type: "module",
  })
  worker.onmessage = (event: MessageEvent<AiResponse>) => {
    worker.terminate()
    onResponse(event.data)
  }
  worker.onerror = (event) => {
    console.error("AI worker error:", event.message)
  }
  worker.postMessage(request)
  return () => worker.terminate()
}
