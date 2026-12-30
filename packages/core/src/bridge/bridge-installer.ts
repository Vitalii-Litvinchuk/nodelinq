/**
 * Opt-in prototype bridge Adapter.
 * Installs exactly two named, non-enumerable, configurable properties
 * (`asEnumerable` and `$` or `.linq`) on built-in collection prototypes.
 * Never modifies indexed properties, Symbol.iterator, constructor, or Symbol.species.
 * @decision DR-001
 */

import { BRIDGE_CONFIG, ConflictPolicy, MESSAGES } from '../config/linq.config.ts';
import type {
  AsEnumerableOptions,
  BridgeConflict,
  BridgeInstallOptions,
  BridgeInstallReport,
  ConflictPolicy as ConflictPolicyType,
} from '../contracts/linq.types.ts';
import { BridgeConflictError, BridgeVersionError } from '../core/errors.ts';

interface InstalledRecord {
  readonly proto: object;
  readonly name: string;
}

interface BridgeState {
  readonly version: string;
  readonly operatorName: string;
  readonly records: InstalledRecord[];
  readonly asFn: Function;
  readonly getterFn: () => unknown;
}

function getMarkerSymbol(): symbol {
  return Symbol.for(BRIDGE_CONFIG.globalSymbolKey);
}

function getGlobalRegistry(): Record<symbol, BridgeState | undefined> {
  return globalThis as unknown as Record<symbol, BridgeState | undefined>;
}

function resolveDefaultTargets(): readonly { readonly name: string; readonly proto: object }[] {
  const targets: { name: string; proto: object }[] = [
    { name: 'Array.prototype', proto: Array.prototype },
    { name: 'TypedArray.prototype', proto: Object.getPrototypeOf(Int8Array.prototype) as object },
    { name: 'String.prototype', proto: String.prototype },
    { name: 'Set.prototype', proto: Set.prototype },
    { name: 'Map.prototype', proto: Map.prototype },
  ];
  if (typeof Iterator === 'function' && Iterator.prototype) {
    targets.push({ name: 'Iterator.prototype', proto: Iterator.prototype });
  }
  return targets;
}

function resolveConflictPolicy(options?: BridgeInstallOptions): ConflictPolicyType {
  if (options?.onConflict !== undefined) {
    return options.onConflict;
  }
  if (
    typeof process !== 'undefined' &&
    process.env &&
    process.env[BRIDGE_CONFIG.envStrict] === BRIDGE_CONFIG.strictEnabledValue
  ) {
    return ConflictPolicy.Throw;
  }
  return ConflictPolicy.Warn;
}

/**
 * Install the opt-in bridge on the six standard collection prototypes (or custom targets).
 * Enforces version isolation via Symbol.for('nodelinq.bridge') and never overwrites
 * existing non-nodelinq properties.
 */
export function installBridge(options?: BridgeInstallOptions): BridgeInstallReport {
  const marker = getMarkerSymbol();
  const registry = getGlobalRegistry();
  const operatorName = options?.operatorName ?? BRIDGE_CONFIG.operatorName;
  const policy = resolveConflictPolicy(options);
  const existing = registry[marker];

  if (existing !== undefined) {
    if (existing.version !== BRIDGE_CONFIG.version) {
      throw new BridgeVersionError(
        MESSAGES.bridgeVersionMismatch(existing.version, BRIDGE_CONFIG.version),
      );
    }
    return {
      version: existing.version,
      operatorName: existing.operatorName,
      installedOn: existing.records.map((r) => `${r.proto.constructor?.name ?? 'Prototype'}.${r.name}`),
      conflicts: [],
      alreadyInstalled: 'yes',
    };
  }

  const lift = options?.lift;
  if (typeof lift !== 'function') {
    throw new TypeError(MESSAGES.nullOrUndefinedCallback);
  }
  const asFn = function (this: unknown, liftOptions?: AsEnumerableOptions) {
    return lift(this, liftOptions);
  };
  const getterFn = function (this: unknown) {
    return lift(this);
  };
  const setterFn = function (this: object, value: unknown): void {
    // Setter shadowing: allow user code doing `arr.$ = meta` to create an own data property.
    if (this !== null && (typeof this === 'object' || typeof this === 'function')) {
      Object.defineProperty(this, operatorName, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  };

  const targets = options?.targets
    ? options.targets.map((proto, i) => ({ name: `CustomTarget[${String(i)}]`, proto }))
    : resolveDefaultTargets();

  const records: InstalledRecord[] = [];
  const installedOn: string[] = [];
  const conflicts: BridgeConflict[] = [];

  try {
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i] as { readonly name: string; readonly proto: object };
      installNamedProperty(
        target.proto,
        target.name,
        BRIDGE_CONFIG.asEnumerableName,
        { value: asFn, writable: true, enumerable: false, configurable: true },
        policy,
        records,
        installedOn,
        conflicts,
      );
      installNamedProperty(
        target.proto,
        target.name,
        operatorName,
        { get: getterFn, set: setterFn, enumerable: false, configurable: true },
        policy,
        records,
        installedOn,
        conflicts,
      );
    }
  } catch (err) {
    // Roll back any properties installed earlier in this call so failed strict installs stay atomic.
    for (let i = records.length - 1; i >= 0; i--) {
      const rec = records[i] as InstalledRecord;
      Reflect.deleteProperty(rec.proto, rec.name);
    }
    throw err;
  }

  registry[marker] = {
    version: BRIDGE_CONFIG.version,
    operatorName,
    records,
    asFn,
    getterFn,
  };

  return {
    version: BRIDGE_CONFIG.version,
    operatorName,
    installedOn,
    conflicts,
    alreadyInstalled: 'no',
  };
}

function installNamedProperty(
  proto: object,
  protoName: string,
  propName: string,
  descriptor: PropertyDescriptor,
  policy: ConflictPolicyType,
  records: InstalledRecord[],
  installedOn: string[],
  conflicts: BridgeConflict[],
): void {
  if (propName in proto) {
    conflicts.push({ prototypeName: protoName, propertyName: propName });
    const message = MESSAGES.bridgeConflict(protoName, propName);
    if (policy === ConflictPolicy.Throw) {
      throw new BridgeConflictError(message);
    }
    if (typeof process !== 'undefined' && typeof process.emitWarning === 'function') {
      process.emitWarning(message, { code: BRIDGE_CONFIG.warningCodeBridgeConflict });
    }
    return;
  }
  Object.defineProperty(proto, propName, descriptor);
  records.push({ proto, name: propName });
  installedOn.push(`${protoName}.${propName}`);
}

/**
 * Remove all properties installed by the active bridge.
 * Primarily intended for isolated unit tests.
 */
export function uninstallBridge(): void {
  const marker = getMarkerSymbol();
  const registry = getGlobalRegistry();
  const state = registry[marker];
  if (state === undefined) {
    return;
  }
  for (let i = 0; i < state.records.length; i++) {
    const rec = state.records[i] as InstalledRecord;
    const current = Object.getOwnPropertyDescriptor(rec.proto, rec.name);
    if (current && (current.value === state.asFn || current.get === state.getterFn)) {
      Reflect.deleteProperty(rec.proto, rec.name);
    }
  }
  Reflect.deleteProperty(registry, marker);
}
