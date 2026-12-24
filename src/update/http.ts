// kleiner timeout-/abbruch-wrapper fuer fetch-basierte update-anfragen: der timeout
// gilt fuer die gesamte operation inklusive body-lesen, nicht nur fuer den verbindungsaufbau.

export interface TimeoutOptions {
  timeoutMs: number;
  signal?: AbortSignal;
}

function abortError(message: string): Error {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

export async function runWithTimeout<T>(
  options: TimeoutOptions,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(abortError("Aborted"));
  if (options.signal?.aborted) {
    controller.abort(abortError("Aborted"));
  } else {
    options.signal?.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    controller.abort(abortError("Timed out"));
  }, Math.max(1, options.timeoutMs));
  const handle = timer as unknown as { unref?: () => void };
  handle.unref?.();
  try {
    return await task(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) {
      const reason = controller.signal.reason;
      if (reason instanceof Error) throw reason;
      throw abortError("Aborted");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}
