/**
 * Diagnostics and error types for @nodelinq/async/channels.
 */

export const CHANNEL_MESSAGES = Object.freeze({
  closed: 'The channel has been closed.',
  invalidCapacity: 'Bounded channel capacity must be a positive integer greater than zero.',
  invalidCompleteTwice: 'Cannot complete a channel more than once.',
});

/** Raised when writing to or reading from a closed channel with no remaining buffered items. */
export class ChannelClosedError extends Error {
  readonly code = 'NODELINQ_CHANNEL_CLOSED';

  constructor(message: string = CHANNEL_MESSAGES.closed, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'ChannelClosedError';
  }
}
