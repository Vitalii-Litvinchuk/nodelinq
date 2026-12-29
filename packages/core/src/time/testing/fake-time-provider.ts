/**
 * Deterministic FakeTimeProvider for unit/integration tests (quarantined in @nodelinq/core/time/testing).
 */

import type { DelayOptions, ITimer, TimeProvider, TimerOptions } from '../contracts.ts';
import { attachDisposeMethod, createProviderDelay } from '../shared.ts';

interface FakeTimerRecord {
  dueAt: number;
  period: number;
  readonly seq: number;
  disposed: boolean;
  readonly callback: (state: unknown) => void;
  readonly state: unknown;
}

export interface FakeTimeProvider extends TimeProvider {
  autoAdvanceAmount: number;
  readonly activeTimerCount: number;
  advance(deltaMs: number): void;
  advanceAsync(deltaMs: number): Promise<void>;
  setUtcNow(epochMs: number): void;
  adjustTime(deltaMs: number): void;
}

class FakeTimeProviderImpl implements FakeTimeProvider {
  private utcNowMs: number;
  private monotonicMs = 0;
  private nextSeq = 1;
  private timers: FakeTimerRecord[] = [];
  autoAdvanceAmount = 0;
  readonly timestampFrequency = 1000;

  constructor(startEpochMs: number) {
    this.utcNowMs = startEpochMs;
  }

  get activeTimerCount(): number {
    let count = 0;
    for (let i = 0; i < this.timers.length; i++) {
      if (!this.timers[i]!.disposed) count++;
    }
    return count;
  }

  getUtcNow(): number {
    const cur = this.utcNowMs;
    if (this.autoAdvanceAmount > 0) {
      this.advance(this.autoAdvanceAmount);
    }
    return cur;
  }

  getTimestamp(): number {
    const cur = this.monotonicMs;
    if (this.autoAdvanceAmount > 0) {
      this.advance(this.autoAdvanceAmount);
    }
    return cur;
  }

  getElapsedTime(startTimestamp: number, endTimestamp?: number): number {
    const end = endTimestamp ?? this.monotonicMs;
    return end - startTimestamp;
  }

  setUtcNow(epochMs: number): void {
    this.utcNowMs = epochMs;
  }

  adjustTime(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) {
      throw new RangeError('adjustTime deltaMs must be a non-negative finite number.');
    }
    this.advance(deltaMs);
  }

  private findEarliestDueIdx(targetMonotonic: number): number {
    let earliestIdx = -1;
    for (let i = 0; i < this.timers.length; i++) {
      const rec = this.timers[i]!;
      if (rec.disposed || rec.dueAt > targetMonotonic) {
        continue;
      }
      if (
        earliestIdx === -1 ||
        rec.dueAt < this.timers[earliestIdx]!.dueAt ||
        (rec.dueAt === this.timers[earliestIdx]!.dueAt && rec.seq < this.timers[earliestIdx]!.seq)
      ) {
        earliestIdx = i;
      }
    }
    return earliestIdx;
  }

  private fireTimerAt(idx: number): void {
    const next = this.timers[idx]!;
    const elapsedStep = Math.max(0, next.dueAt - this.monotonicMs);
    this.monotonicMs += elapsedStep;
    this.utcNowMs += elapsedStep;

    if (Number.isFinite(next.period) && next.period > 0) {
      next.dueAt += next.period;
    } else {
      this.timers.splice(idx, 1);
    }

    next.callback(next.state);
  }

  advance(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) {
      throw new RangeError('advance deltaMs must be a non-negative finite number.');
    }
    const targetMonotonic = this.monotonicMs + deltaMs;
    const targetUtc = this.utcNowMs + deltaMs;

    while (true) {
      const earliestIdx = this.findEarliestDueIdx(targetMonotonic);
      if (earliestIdx === -1) {
        break;
      }
      this.fireTimerAt(earliestIdx);
    }

    this.monotonicMs = targetMonotonic;
    this.utcNowMs = targetUtc;
    this.compactDisposed();
  }

  async advanceAsync(deltaMs: number): Promise<void> {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) {
      throw new RangeError('advanceAsync deltaMs must be a non-negative finite number.');
    }
    const targetMonotonic = this.monotonicMs + deltaMs;
    const targetUtc = this.utcNowMs + deltaMs;

    for (let m = 0; m < 4; m++) {
      await Promise.resolve();
    }

    while (true) {
      const earliestIdx = this.findEarliestDueIdx(targetMonotonic);
      if (earliestIdx === -1) {
        break;
      }
      this.fireTimerAt(earliestIdx);
      for (let m = 0; m < 6; m++) {
        await Promise.resolve();
      }
    }

    this.monotonicMs = targetMonotonic;
    this.utcNowMs = targetUtc;
    this.compactDisposed();
    for (let m = 0; m < 4; m++) {
      await Promise.resolve();
    }
  }

  createTimer(
    callback: (state: unknown) => void,
    state: unknown,
    dueTimeMs: number,
    periodMs: number,
    _options?: TimerOptions,
  ): ITimer {
    let record: FakeTimerRecord | undefined;

    const schedule = (dueMs: number, perMs: number): void => {
      if (record !== undefined) {
        record.disposed = true;
      }
      if (!Number.isFinite(dueMs) || dueMs < 0) {
        record = undefined;
        return;
      }
      record = {
        dueAt: this.monotonicMs + dueMs,
        period: perMs,
        seq: this.nextSeq++,
        disposed: false,
        callback,
        state,
      };
      this.timers.push(record);
    };

    let timerDisposed = false;
    const dispose = (): void => {
      if (timerDisposed) return;
      timerDisposed = true;
      if (record !== undefined) {
        record.disposed = true;
        record = undefined;
      }
    };

    const timer = {
      change(nextDueMs: number, nextPeriodMs: number): boolean {
        if (timerDisposed) return false;
        schedule(nextDueMs, nextPeriodMs);
        return true;
      },
      dispose,
    } as ITimer;

    attachDisposeMethod(timer, dispose);
    schedule(dueTimeMs, periodMs);
    return timer;
  }

  delay(delayMs: number, options?: DelayOptions): Promise<void> {
    return createProviderDelay(() => this, delayMs, options);
  }

  private compactDisposed(): void {
    let write = 0;
    for (let i = 0; i < this.timers.length; i++) {
      const rec = this.timers[i]!;
      if (!rec.disposed) {
        this.timers[write++] = rec;
      }
    }
    this.timers.length = write;
  }
}

/** Create a deterministic FakeTimeProvider starting at the given UTC epoch timestamp. */
/* @__NO_SIDE_EFFECTS__ */
export function createFakeTimeProvider(startEpochMs: number = 1_767_225_600_000): FakeTimeProvider {
  return new FakeTimeProviderImpl(startEpochMs);
}
