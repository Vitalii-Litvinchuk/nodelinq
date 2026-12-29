/**
 * Sink target accepting and discarding all messages (for filtered link drains).
 */

import type { DataflowMessageHeader, DataflowMessageStatus, ITargetBlock } from './contracts.ts';
import { createCompletionPair } from './protocol.ts';

/** Create a Dataflow target block that accepts and drops every offered message. */
/* @__NO_SIDE_EFFECTS__ */
export function nullTarget<T = unknown>(): ITargetBlock<T> {
  const done = createCompletionPair();
  let closed = false;

  return {
    completion: done.completion,
    offerMessage(_header: DataflowMessageHeader, _value: T): DataflowMessageStatus {
      return closed ? 'declined' : 'accepted';
    },
    complete(): void {
      if (closed) return;
      closed = true;
      done.resolve();
    },
    fault(err: unknown): void {
      if (closed) return;
      closed = true;
      done.reject(err);
    },
  };
}
