/**
 * Partner Gateway HTTP client protected by ALL 6 @nodelinq/async/resilience strategies:
 * fallback -> hedging -> retry (decorrelatedJitterV2) -> circuitBreaker (ManualControl)
 * -> rateLimiter -> timeout, plus getActiveResilienceContext() correlation tracking.
 */

import {
  circuitBreaker,
  createResiliencePipeline,
  fallback,
  getActiveResilienceContext,
  hedging,
  rateLimiter,
  retry,
  timeout,
  type CircuitBreakerManualControl,
  type CircuitBreakerState,
  type RateLimiterLike,
} from '@nodelinq/async/resilience';
import { getSystemTimeProvider, type TimeProviderLike } from '@nodelinq/core/time';
import { AuthVerdict, CLEARFLOW_DEFAULTS, ExecutionSource, FX_TO_USD } from '../../shared/config.ts';
import type { NormalizedOrder, PartnerAuthResult } from '../../shared/contracts.ts';

export interface PartnerClientOptions {
  readonly baseUrl: string;
  readonly limiter: RateLimiterLike;
  readonly timeProvider?: TimeProviderLike;
  readonly timeoutMs?: number;
  readonly maxRetryAttempts?: number;
  readonly hedgeDelayMs?: number;
  readonly fetchImpl?: (url: string, signal?: AbortSignal) => Promise<{
    readonly ok: boolean;
    readonly status: number;
    readonly json: () => Promise<unknown>;
  }>;
  readonly onFallbackUsed?: () => void;
}

export interface PartnerClient {
  authorize(order: NormalizedOrder, signal?: AbortSignal): Promise<PartnerAuthResult>;
  getBreakerState(): CircuitBreakerState;
  isolateBreaker(): void;
  closeBreaker(): void;
}

function defaultFetch(url: string, signal?: AbortSignal) {
  return fetch(url, signal ? { signal } : undefined);
}

/** Compose a Polly v8-aligned resilience pipeline around Partner Gateway HTTP authorization. */
export function createPartnerClient(options: PartnerClientOptions): PartnerClient {
  const clock = options.timeProvider ?? getSystemTimeProvider();
  const doFetch = options.fetchImpl ?? defaultFetch;
  let manualControl: CircuitBreakerManualControl | null = null;
  let stateReader: () => CircuitBreakerState = () => 'closed';

  const shouldHandleError = ({ error }: { readonly error?: unknown }): boolean => error !== undefined;

  const pipeline = createResiliencePipeline<PartnerAuthResult>(
    fallback<PartnerAuthResult>({
      shouldHandle: shouldHandleError,
      onFallback: () => options.onFallbackUsed?.(),
      fallbackAction: ({ context }) => {
        const order = context.metadata?.order as NormalizedOrder | undefined;
        const correlationId = String(context.metadata?.correlationId ?? 'corr-fallback');
        const fxRate = order ? (FX_TO_USD[order.currency as keyof typeof FX_TO_USD] ?? 1.0) : 1.0;
        return {
          orderId: order?.id ?? 'unknown',
          authVerdict: AuthVerdict.Authorized,
          authCode: 'DEGRADED-LOCAL',
          fxRate,
          binRiskScore: order?.scanFlags.includes('high-risk-bin') ? 0.8 : 0.35,
          providerLatencyMs: 0,
          executionSource: ExecutionSource.LocalFallback,
          correlationId,
        };
      },
    }),
    hedging<PartnerAuthResult>({
      maxHedgedAttempts: 1,
      delayMs: options.hedgeDelayMs ?? CLEARFLOW_DEFAULTS.partnerHedgeDelayMs,
      timeProvider: clock,
      shouldHandle: shouldHandleError,
    }),
    retry<PartnerAuthResult>({
      maxRetryAttempts: options.maxRetryAttempts ?? CLEARFLOW_DEFAULTS.partnerRetryAttempts,
      backoffType: 'decorrelatedJitterV2',
      delayMs: 30,
      maxDelayMs: 400,
      timeProvider: clock,
      shouldHandle: shouldHandleError,
    }),
    circuitBreaker<PartnerAuthResult>({
      failureRatio: 0.6,
      minimumThroughput: 4,
      samplingDurationMs: 10_000,
      breakDurationMs: 4000,
      timeProvider: clock,
      shouldHandle: shouldHandleError,
      attachControls: (controls) => {
        manualControl = controls.manualControl;
        stateReader = controls.stateProvider;
      },
    }),
    rateLimiter({
      limiter: options.limiter,
      permitCount: 1,
      acquireTimeoutMs: 500,
      timeProvider: clock,
    }),
    timeout({
      timeoutMs: options.timeoutMs ?? CLEARFLOW_DEFAULTS.partnerTimeoutMs,
      timeProvider: clock,
    }),
  );

  return {
    async authorize(order: NormalizedOrder, signal?: AbortSignal): Promise<PartnerAuthResult> {
      const correlationId = `cf-${order.id}-${String(clock.getUtcNow())}`;
      const startTs = clock.getTimestamp();
      const targetUrl = `${options.baseUrl}/auth?orderId=${encodeURIComponent(order.id)}&currency=${encodeURIComponent(order.currency)}&bin=${encodeURIComponent(order.binPrefix)}`;

      return pipeline.execute(
        async (ctx) => {
          const activeCtx = getActiveResilienceContext();
          const activeCorr = String(activeCtx?.metadata?.correlationId ?? ctx.metadata?.correlationId ?? correlationId);
          const response = await doFetch(targetUrl, ctx.signal);
          if (!response.ok) {
            throw new Error(`Partner HTTP ${String(response.status)}`);
          }
          const body = (await response.json()) as {
            readonly orderId?: string;
            readonly authorized?: boolean;
            readonly authCode?: string;
            readonly fxRate?: number;
            readonly binRiskScore?: number;
          };
          return {
            orderId: body.orderId ?? order.id,
            authVerdict: body.authorized === false ? AuthVerdict.Declined : AuthVerdict.Authorized,
            authCode: body.authCode ?? 'AUTH-OK',
            fxRate: body.fxRate ?? 1.0,
            binRiskScore: body.binRiskScore ?? 0.15,
            providerLatencyMs: Math.max(0, clock.getElapsedTime(startTs)),
            executionSource: ExecutionSource.Partner,
            correlationId: activeCorr,
          };
        },
        {
          operationKey: 'partner.authorize',
          ...(signal ? { signal } : {}),
          metadata: { order, correlationId },
        },
      );
    },
    getBreakerState: () => stateReader(),
    isolateBreaker: () => manualControl?.isolate(),
    closeBreaker: () => manualControl?.close(),
  };
}
