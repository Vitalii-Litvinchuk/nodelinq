/**
 * SLA deadline scheduler backed by @nodelinq/core/collections/priority-queue
 * (4-ary min-heap with contiguous Float64Array SoA priorities).
 */

import { createPriorityQueue } from '@nodelinq/core/collections/priority-queue';

export interface SlaTicket {
  readonly orderId: string;
  readonly merchantId: string;
  readonly dueAtMs: number;
}

export interface SlaScheduler {
  readonly count: number;
  schedule(ticket: SlaTicket): void;
  drainOverdue(nowMs: number): readonly SlaTicket[];
  peekNext(): SlaTicket | undefined;
  clear(): void;
}

/** Create a min-heap SLA deadline tracker ordering earliest due timestamps first. */
export function createSlaScheduler(initialCapacity = 128): SlaScheduler {
  const heap = createPriorityQueue<SlaTicket>({
    numericPriority: true,
    initialCapacity,
  });

  return {
    get count() {
      return heap.count;
    },
    schedule(ticket: SlaTicket): void {
      heap.enqueue(ticket, ticket.dueAtMs);
    },
    drainOverdue(nowMs: number): readonly SlaTicket[] {
      const overdue: SlaTicket[] = [];
      while (!heap.isEmpty) {
        const peek = heap.tryPeek();
        if (!peek.ok || peek.priority > nowMs) {
          break;
        }
        const popped = heap.tryDequeue();
        if (popped.ok) {
          overdue.push(popped.element);
        }
      }
      return overdue;
    },
    peekNext(): SlaTicket | undefined {
      const peek = heap.tryPeek();
      return peek.ok ? peek.element : undefined;
    },
    clear(): void {
      heap.clear();
    },
  };
}
