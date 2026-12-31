// Keep one clock for all workers below the venue's 10 requests/s/IP quota.
// Only dispatched work consumes time. Aborted chart switches leave no slots.
const SPACING_MS = 125;
const CHART_BURST = 2;

export function createBitunixPacer() {
  const charts = new Set<() => void>();
  const background = new Set<() => void>();
  let chartStarts = 0;
  let nextStart = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function dispatch() {
    if (timer !== undefined || (!charts.size && !background.size)) return;
    const now = performance.now();
    if (now < nextStart) {
      timer = setTimeout(() => {
        timer = undefined;
        dispatch();
      }, Math.ceil(nextStart - now));
      return;
    }

    // FIFO within each queue. Let a waiting scan through at least once
    // every three starts, even during a continuous stream of chart opens.
    const foreground = charts.size > 0 && (!background.size || chartStarts < CHART_BURST);
    const queue = foreground ? charts : background;
    const start = queue.values().next().value!;
    queue.delete(start);
    chartStarts = foreground && background.size ? chartStarts + 1 : 0;
    nextStart = now + SPACING_MS;
    start();
    dispatch();
  }

  return function waitForSlot(foreground: boolean, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      signal?.throwIfAborted();
      const queue = foreground ? charts : background;
      const start = () => {
        signal?.removeEventListener("abort", abort);
        resolve();
      };
      const abort = () => {
        queue.delete(start);
        if (!charts.size && !background.size) {
          clearTimeout(timer);
          timer = undefined;
        }
        reject(signal?.reason);
      };
      queue.add(start);
      signal?.addEventListener("abort", abort, { once: true });
      dispatch();
    });
  };
}
