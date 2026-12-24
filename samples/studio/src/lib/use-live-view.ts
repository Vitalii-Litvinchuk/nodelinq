/**
 * Thin Solid 2.0 adapter over @nodelinq/live (zero Proxy-in-Proxy, deterministic disposal).
 */

import { createSignal, onSettled, type Accessor } from 'solid-js';
import type { LiveView } from '@nodelinq/live';

export function useLiveView<T>(view: LiveView<T>): Accessor<readonly T[]> {
  const [snapshot, setSnapshot] = createSignal<readonly T[]>(view.snapshot(), { equals: false });
  onSettled(() => {
    setSnapshot(view.snapshot());
    const unsub = view.subscribe((next) => {
      setSnapshot(next);
    });
    return () => {
      unsub();
      view.dispose();
    };
  });
  return snapshot;
}
