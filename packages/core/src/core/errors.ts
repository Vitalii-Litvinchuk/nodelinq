/**
 * Domain-specific error classes with English diagnostic messages.
 * Zero parameter properties to remain compatible with erasableSyntaxOnly.
 */

/** Thrown when a single-use Iterator sequence is iterated more than once. */
export class SequenceConsumedError extends Error {
  readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = 'SequenceConsumedError';
    this.code = 'NODELINQ_SEQUENCE_CONSUMED';
  }
}

/** Thrown when runtime elements violate the Domain constraint of the target shape. */
export class ShapeViolationError extends Error {
  readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = 'ShapeViolationError';
    this.code = 'NODELINQ_SHAPE_VIOLATION';
  }
}

/** Thrown under `.numeric('throw')` when a value loses precision or overflows an integer shape. */
export class NumericLossError extends Error {
  readonly code: string;
  readonly value: number;
  readonly targetType: string;

  constructor(message: string, value: number, targetType: string) {
    super(message);
    this.name = 'NumericLossError';
    this.code = 'NODELINQ_NUMERIC_LOSS';
    this.value = value;
    this.targetType = targetType;
  }
}

/** Thrown when two different versions of @nodelinq/core attempt to install the global bridge. */
export class BridgeVersionError extends Error {
  readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = 'BridgeVersionError';
    this.code = 'NODELINQ_BRIDGE_VERSION';
  }
}

/** Thrown when a bridge property collides with an existing prototype property in strict mode. */
export class BridgeConflictError extends Error {
  readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = 'BridgeConflictError';
    this.code = 'NODELINQ_BRIDGE_CONFLICT';
  }
}
