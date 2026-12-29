/**
 * Multiplexed AbortSignal subscription hub backed by WeakMap<AbortSignal, AbortHub>.
 * Attaches at most 1 listener per AbortSignal regardless of waiter count (0 MaxListenersExceededWarning)
 * and automatically detaches once active waiters drop to zero.
 */

interface AbortHub {
  readonly listeners: Set<() => void>;
  readonly onAbort: () => void;
}

const hubRegistry: WeakMap<AbortSignal, AbortHub> = /* @__PURE__ */ new WeakMap();

/** Subscribe a one-shot callback to an AbortSignal with automatic cleanup. */
export function subscribeAbort(signal: AbortSignal, callback: () => void): () => void {
  if (signal.aborted) {
    callback();
    return () => {};
  }

  let hub = hubRegistry.get(signal);
  if (hub === undefined) {
    const listeners = new Set<() => void>();
    const onAbort = (): void => {
      hubRegistry.delete(signal);
      signal.removeEventListener('abort', onAbort);
      const snapshot = Array.from(listeners);
      listeners.clear();
      for (let i = 0; i < snapshot.length; i++) {
        snapshot[i]!();
      }
    };
    hub = { listeners, onAbort };
    hubRegistry.set(signal, hub);
    signal.addEventListener('abort', onAbort, { once: true });
  }

  hub.listeners.add(callback);

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    const current = hubRegistry.get(signal);
    if (current === undefined) return;
    current.listeners.delete(callback);
    if (current.listeners.size === 0) {
      hubRegistry.delete(signal);
      signal.removeEventListener('abort', current.onAbort);
    }
  };
}
