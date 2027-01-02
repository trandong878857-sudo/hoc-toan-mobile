const MAX_HANDLED_CATCH_RING_V605 = 200;
const handledCatchRingV605: Array<{ at: number; msg: string }> = [];

export function recordHandledCatchV605(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (handledCatchRingV605.length >= MAX_HANDLED_CATCH_RING_V605) {
    handledCatchRingV605.shift();
  }
  handledCatchRingV605.push({ at: Date.now(), msg: msg.slice(0, 240) });
}

export function getHandledCatchRingSnapshotV605(): Array<{ at: number; msg: string }> {
  return [...handledCatchRingV605];
}

(globalThis as unknown as { __hghdCatchV605?: (e: unknown) => void }).__hghdCatchV605 = recordHandledCatchV605;

export function safeParseJsonV605<T = any>(raw: string, fallback?: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    recordHandledCatchV605(err);
    if (arguments.length >= 2) {
      return fallback as T;
    }
    throw err;
  }
}

export async function fetchWithTimeoutV605(
  input: string,
  init?: RequestInit,
  timeoutMs = 25_000,
): Promise<Response> {
  if (init?.signal || typeof AbortController === 'undefined') {
    const controllerFallback = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const signal = init?.signal ?? controllerFallback?.signal;
    return fetch(input, signal ? { ...init, signal } : init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort();
    } catch (err) {
      recordHandledCatchV605(err);
    }
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function scheduleManagedTimeoutV605(fn: (...args: any[]) => void, delayMs: number): () => void {
  let id: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    id = null;
    fn();
  }, delayMs);
  return () => {
    if (id !== null) {
      clearTimeout(id);
      id = null;
    }
  };
}

export function sleepMsV605(delayMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      resolve();
    }, delayMs);
  });
}
