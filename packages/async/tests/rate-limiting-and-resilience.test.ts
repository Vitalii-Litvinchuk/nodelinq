import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFakeTimeProvider } from '../../core/src/time/testing/index.ts';
import {
  createChainedRateLimiter,
  createConcurrencyLimiter,
  createFixedWindowRateLimiter,
  createPartitionedRateLimiter,
  createSlidingWindowRateLimiter,
  createTokenBucketRateLimiter,
} from '../src/rate-limiting/index.ts';
import {
  BrokenCircuitError,
  circuitBreaker,
  type CircuitBreakerManualControl,
  type CircuitBreakerState,
  createResiliencePipeline,
  fallback,
  getActiveResilienceContext,
  hedging,
  IsolatedCircuitError,
  rateLimiter,
  RateLimitRejectedError,
  retry,
  timeout,
  TimeoutRejectedError,
} from '../src/resilience/node.ts';

describe('@nodelinq/async/rate-limiting (Wave 3)', () => {
  it('enforces ConcurrencyLimiter oldestFirst / newestFirst queue ordering and disposal', async () => {
    const oldest = createConcurrencyLimiter({ permitLimit: 1, queueLimit: 3, queueProcessingOrder: 'oldestFirst' });
    const l1 = oldest.attemptAcquire();
    assert.equal(l1.isAcquired, true);
    assert.equal(oldest.attemptAcquire().isAcquired, false);

    const order: string[] = [];
    const pA = oldest.acquireAsync().then((l) => { order.push('A'); l.dispose(); });
    const pB = oldest.acquireAsync().then((l) => { order.push('B'); l.dispose(); });
    l1.dispose();
    await Promise.all([pA, pB]);
    assert.deepEqual(order, ['A', 'B']);
    oldest.dispose();

    const newest = createConcurrencyLimiter({ permitLimit: 1, queueLimit: 3, queueProcessingOrder: 'newestFirst' });
    const n1 = newest.attemptAcquire();
    const lifoOrder: string[] = [];
    const p1 = newest.acquireAsync().then((l) => { lifoOrder.push('first'); l.dispose(); });
    const p2 = newest.acquireAsync().then((l) => { lifoOrder.push('second'); l.dispose(); });
    n1.dispose();
    await Promise.all([p1, p2]);
    assert.deepEqual(lifoOrder, ['second', 'first']);
    newest.dispose();
  });

  it('runs FixedWindow, SlidingWindow (Uint32Array segments), and TokenBucket deterministically on FakeTimeProvider', async () => {
    const fake = createFakeTimeProvider(1_000);

    const fixed = createFixedWindowRateLimiter({
      permitLimit: 2,
      windowMs: 100,
      queueLimit: 2,
      timeProvider: fake,
    });
    assert.equal(fixed.attemptAcquire().isAcquired, true);
    assert.equal(fixed.attemptAcquire().isAcquired, true);
    const rej = fixed.attemptAcquire();
    assert.equal(rej.isAcquired, false);
    assert.equal(rej.retryAfterMs, 100);

    let queuedAcquired = false;
    const qp = fixed.acquireAsync().then((l) => {
      queuedAcquired = l.isAcquired;
    });
    await fake.advanceAsync(100);
    await qp;
    assert.equal(queuedAcquired, true);
    fixed.dispose();

    const sliding = createSlidingWindowRateLimiter({
      permitLimit: 3,
      windowMs: 100,
      segmentsPerWindow: 2,
      timeProvider: fake,
    });
    assert.equal(sliding.attemptAcquire(2).isAcquired, true);
    await fake.advanceAsync(50);
    assert.equal(sliding.attemptAcquire(1).isAcquired, true);
    assert.equal(sliding.attemptAcquire(1).isAcquired, false);
    await fake.advanceAsync(50);
    // First 50ms segment (2 permits) expired; 1 permit from second segment stays used -> 2 free
    assert.equal(sliding.attemptAcquire(2).isAcquired, true);
    sliding.dispose();

    const bucket = createTokenBucketRateLimiter({
      tokenLimit: 4,
      tokensPerPeriod: 2,
      replenishmentPeriodMs: 100,
      timeProvider: fake,
    });
    assert.equal(bucket.attemptAcquire(4).isAcquired, true);
    assert.equal(bucket.attemptAcquire(1).isAcquired, false);
    await fake.advanceAsync(100);
    assert.equal(bucket.attemptAcquire(2).isAcquired, true);
    bucket.dispose();
  });

  it('evicts idle partitions via LRU in PartitionedRateLimiter and rolls back ChainedRateLimiter atomically', async () => {
    let disposedKeys = 0;
    const part = createPartitionedRateLimiter<string>({
      maxPartitions: 2,
      createLimiter: () => {
        const inner = createConcurrencyLimiter({ permitLimit: 1 });
        return {
          ...inner,
          dispose(): void {
            disposedKeys++;
            inner.dispose();
          },
        };
      },
    });
    part.attemptAcquire('tenant-a').dispose();
    part.attemptAcquire('tenant-b').dispose();
    part.attemptAcquire('tenant-a').dispose(); // touches tenant-a -> tenant-b is LRU
    part.attemptAcquire('tenant-c').dispose(); // evicts tenant-b
    assert.equal(part.partitionCount, 2);
    assert.equal(disposedKeys, 1);
    part.dispose();

    const c1 = createConcurrencyLimiter({ permitLimit: 1 });
    const c2 = createConcurrencyLimiter({ permitLimit: 1 });
    const blocker = c2.attemptAcquire();
    const chained = createChainedRateLimiter([c1, c2]);

    const failed = chained.attemptAcquire();
    assert.equal(failed.isAcquired, false);
    // c1 must be rolled back immediately when c2 fails
    assert.equal(c1.getStatistics().currentAvailablePermits, 1);

    blocker.dispose();
    const ok = await chained.acquireAsync();
    assert.equal(ok.isAcquired, true);
    assert.equal(c1.getStatistics().currentAvailablePermits, 0);
    assert.equal(c2.getStatistics().currentAvailablePermits, 0);
    ok.dispose();
    assert.equal(c1.getStatistics().currentAvailablePermits, 1);
    assert.equal(c2.getStatistics().currentAvailablePermits, 1);
    chained.dispose();
  });
});

describe('@nodelinq/async/resilience (Wave 3)', () => {
  it('retries with DecorrelatedJitterBackoffV2 on FakeTimeProvider, enforces timeout & fallback, and composes RateLimiterLike', async () => {
    const fake = createFakeTimeProvider();
    let calls = 0;
    const observedDelays: number[] = [];

    const pipeline = createResiliencePipeline<string>(
      fallback({
        shouldHandle: (o) => o.error instanceof TimeoutRejectedError,
        fallbackAction: () => 'fallback-ok',
      }),
      retry({
        maxRetryAttempts: 2,
        backoffType: 'decorrelatedJitterV2',
        delayMs: 50,
        timeProvider: fake,
        random: () => 0.5,
        onRetry: (info) => {
          observedDelays.push(info.delayMs);
        },
      }),
      timeout({ timeoutMs: 25, timeProvider: fake }),
    );

    const runPromise = pipeline.execute(async (ctx) => {
      calls++;
      assert.equal(getActiveResilienceContext()?.operationKey, 'order-sync');
      if (calls === 1) {
        await new Promise((_res, rej) => {
          ctx.signal?.addEventListener('abort', () => rej(ctx.signal!.reason), { once: true });
        });
      }
      if (calls === 2) {
        throw new Error('transient');
      }
      return 'live-ok';
    }, { operationKey: 'order-sync' });

    // 1st attempt times out at 25ms, then retry waits observedDelays[0], 2nd fails, waits observedDelays[1], 3rd succeeds
    await fake.advanceAsync(500);
    assert.equal(await runPromise, 'live-ok');
    assert.equal(calls, 3);
    assert.equal(observedDelays.length, 2);
    assert.equal(fake.activeTimerCount, 0);

    // RateLimiterLike integration via structural contract
    const limiter = createConcurrencyLimiter({ permitLimit: 1 });
    const held = limiter.attemptAcquire();
    const limitedPipe = createResiliencePipeline(rateLimiter(limiter));
    await assert.rejects(() => limitedPipe.execute(async () => 'x'), RateLimitRejectedError);
    held.dispose();
    assert.equal(await limitedPipe.execute(async () => 'acquired'), 'acquired');
    limiter.dispose();
  });

  it('transitions CircuitBreaker (closed -> open -> halfOpen -> closed / isolated) and hedges speculative calls', async () => {
    const fake = createFakeTimeProvider();
    let controls!: {
      readonly manualControl: CircuitBreakerManualControl;
      readonly stateProvider: () => CircuitBreakerState;
    };

    const cbPipe = createResiliencePipeline<string>(
      circuitBreaker({
        failureRatio: 0.5,
        minimumThroughput: 2,
        samplingDurationMs: 1000,
        breakDurationMs: 200,
        timeProvider: fake,
        attachControls: (c) => { controls = c; },
      }),
    );

    await assert.rejects(() => cbPipe.execute(async () => { throw new Error('boom1'); }));
    await assert.rejects(() => cbPipe.execute(async () => { throw new Error('boom2'); }));
    assert.equal(controls.stateProvider(), 'open');
    await assert.rejects(() => cbPipe.execute(async () => 'blocked'), BrokenCircuitError);

    await fake.advanceAsync(200);
    assert.equal(controls.stateProvider(), 'halfOpen');
    assert.equal(await cbPipe.execute(async () => 'recovered'), 'recovered');
    assert.equal(controls.stateProvider(), 'closed');

    controls.manualControl.isolate();
    await assert.rejects(() => cbPipe.execute(async () => 'isolated'), IsolatedCircuitError);
    controls.manualControl.close();
    assert.equal(await cbPipe.execute(async () => 'open-again'), 'open-again');

    // Staggered hedging cancels slow loser via AbortController when hedge #1 wins
    let abortedAttempts = 0;
    const hedgePipe = createResiliencePipeline<string>(
      hedging({
        maxHedgedAttempts: 1,
        delayMs: 50,
        timeProvider: fake,
      }),
    );
    const hedgePromise = hedgePipe.execute(async (ctx) => {
      if (ctx.attemptNumber === 0) {
        return await new Promise<string>((resolve) => {
          ctx.signal?.addEventListener('abort', () => {
            abortedAttempts++;
            resolve('cancelled-slow');
          }, { once: true });
        });
      }
      return 'fast-hedge';
    });
    await fake.advanceAsync(50);
    assert.equal(await hedgePromise, 'fast-hedge');
    assert.equal(abortedAttempts, 1);
    assert.equal(fake.activeTimerCount, 0);
  });
});
