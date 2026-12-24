/**
 * Detects the runtime ShapeDescriptor for any supported collection and returns
 * a live, non-copying SourceReader combining push and pull iteration.
 */

import { DEFAULT_SHAPES, MESSAGES, ShapeKind, TextUnit } from '../config/linq.config.ts';
import type { AsEnumerableOptions, ShapeDescriptor, SourceReader, TextUnit as TextUnitType } from '../contracts/linq.types.ts';
import { SequenceConsumedError } from './errors.ts';

const typedShapeCache = new Map<Function, ShapeDescriptor>();

/**
 * Inspect a runtime value and build a SourceReader preserving its native shape.
 * Throws TypeError for null/undefined or unsupported non-iterable values.
 */
export function readSource<T>(source: unknown, options?: AsEnumerableOptions): SourceReader<T> {
  if (source === null || source === undefined) {
    throw new TypeError(MESSAGES.nullOrUndefinedSource);
  }
  if (typeof source === 'string') {
    const unit = options?.unit ?? TextUnit.CodePoint;
    return createStringReader(source, unit) as unknown as SourceReader<T>;
  }
  if (Array.isArray(source)) {
    return createArrayReader(source as readonly T[]);
  }
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(source)) {
    return createBufferReader(source) as unknown as SourceReader<T>;
  }
  if (ArrayBuffer.isView(source) && !(source instanceof DataView)) {
    return createTypedArrayReader(source as unknown as ArrayLike<T> & Iterable<T>) as SourceReader<T>;
  }
  if (source instanceof Set) {
    return createSetReader(source as Set<T>);
  }
  if (source instanceof Map) {
    return createMapReader(source as Map<unknown, unknown>) as unknown as SourceReader<T>;
  }
  if (isIteratorObject(source)) {
    return createSingleUseIteratorReader(source as Iterator<T>);
  }
  if (isIterable(source)) {
    return createGenericIterableReader(source as Iterable<T>);
  }
  if (isArrayLike(source)) {
    return createArrayLikeReader(source as ArrayLike<T>);
  }
  throw new TypeError(MESSAGES.unsupportedSource);
}

function getTypedShape(ctor: Function): ShapeDescriptor {
  const cached = typedShapeCache.get(ctor);
  if (cached !== undefined) {
    return cached;
  }
  const descriptor: ShapeDescriptor = Object.freeze({
    kind: ShapeKind.Typed,
    ctor,
    unit: TextUnit.CodePoint,
    readonlyMode: 'mutable',
    ctorName: ctor.name,
  });
  typedShapeCache.set(ctor, descriptor);
  return descriptor;
}

function getStringShape(unit: TextUnitType): ShapeDescriptor {
  switch (unit) {
    case TextUnit.CodeUnit:
      return DEFAULT_SHAPES.stringCodeUnit;
    case TextUnit.Grapheme:
      return DEFAULT_SHAPES.stringGrapheme;
    default:
      return DEFAULT_SHAPES.stringCodePoint;
  }
}

function createArrayReader<T>(source: readonly T[]): SourceReader<T> {
  // Always lower Array subclasses to plain Array (avoid invoking custom constructors).
  return {
    shape: DEFAULT_SHAPES.array,
    singleUseMode: 'reusable',
    tryGetCount: () => source.length,
    tryGetAt: (index: number) => (index >= 0 && index < source.length ? source[index] : undefined),
    forEachWhile(sink: (item: T) => boolean): void {
      // Read length live so mutations made between lift and lower are observed.
      for (let i = 0; i < source.length; i++) {
        if (!sink(source[i] as T)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<T> {
      for (let i = 0; i < source.length; i++) {
        yield source[i] as T;
      }
    },
  };
}

function createArrayLikeReader<T>(source: ArrayLike<T>): SourceReader<T> {
  return {
    shape: DEFAULT_SHAPES.array,
    singleUseMode: 'reusable',
    tryGetCount: () => source.length,
    tryGetAt: (index: number) => (index >= 0 && index < source.length ? source[index] : undefined),
    forEachWhile(sink: (item: T) => boolean): void {
      for (let i = 0; i < source.length; i++) {
        if (!sink(source[i] as T)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<T> {
      for (let i = 0; i < source.length; i++) {
        yield source[i] as T;
      }
    },
  };
}

function createBufferReader(source: Buffer): SourceReader<number> {
  return {
    shape: DEFAULT_SHAPES.buffer,
    singleUseMode: 'reusable',
    tryGetCount: () => source.length,
    tryGetAt: (index: number) => (index >= 0 && index < source.length ? source[index] : undefined),
    forEachWhile(sink: (item: number) => boolean): void {
      for (let i = 0; i < source.length; i++) {
        if (!sink(source[i] as number)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<number> {
      for (let i = 0; i < source.length; i++) {
        yield source[i] as number;
      }
    },
  };
}

function createTypedArrayReader<T>(source: ArrayLike<T> & Iterable<T>): SourceReader<T> {
  const shape = getTypedShape(source.constructor);
  return {
    shape,
    singleUseMode: 'reusable',
    tryGetCount: () => source.length,
    tryGetAt: (index: number) => (index >= 0 && index < source.length ? source[index] : undefined),
    forEachWhile(sink: (item: T) => boolean): void {
      for (let i = 0; i < source.length; i++) {
        if (!sink(source[i] as T)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<T> {
      for (let i = 0; i < source.length; i++) {
        yield source[i] as T;
      }
    },
  };
}

function createStringReader(source: string, unit: TextUnitType): SourceReader<string> {
  const shape = getStringShape(unit);
  if (unit === TextUnit.CodeUnit) {
    return createCodeUnitStringReader(source, shape);
  }
  if (unit === TextUnit.Grapheme) {
    return createGraphemeStringReader(source, shape);
  }
  return createCodePointStringReader(source, shape);
}

function createCodeUnitStringReader(source: string, shape: ShapeDescriptor): SourceReader<string> {
  return {
    shape,
    singleUseMode: 'reusable',
    tryGetCount: () => source.length,
    tryGetAt: (index: number) => (index >= 0 && index < source.length ? source[index] : undefined),
    forEachWhile(sink: (item: string) => boolean): void {
      for (let i = 0; i < source.length; i++) {
        if (!sink(source[i] as string)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<string> {
      for (let i = 0; i < source.length; i++) {
        yield source[i] as string;
      }
    },
  };
}

function createCodePointStringReader(source: string, shape: ShapeDescriptor): SourceReader<string> {
  return {
    shape,
    singleUseMode: 'reusable',
    tryGetCount: () => undefined,
    tryGetAt: () => undefined,
    forEachWhile(sink: (item: string) => boolean): void {
      for (const ch of source) {
        if (!sink(ch)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<string> {
      for (const ch of source) {
        yield ch;
      }
    },
  };
}

function createGraphemeStringReader(source: string, shape: ShapeDescriptor): SourceReader<string> {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return {
    shape,
    singleUseMode: 'reusable',
    tryGetCount: () => undefined,
    tryGetAt: () => undefined,
    forEachWhile(sink: (item: string) => boolean): void {
      for (const part of segmenter.segment(source)) {
        if (!sink(part.segment)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<string> {
      for (const part of segmenter.segment(source)) {
        yield part.segment;
      }
    },
  };
}

function createSetReader<T>(source: Set<T>): SourceReader<T> {
  return {
    shape: DEFAULT_SHAPES.set,
    singleUseMode: 'reusable',
    tryGetCount: () => source.size,
    tryGetAt: () => undefined,
    forEachWhile(sink: (item: T) => boolean): void {
      for (const item of source) {
        if (!sink(item)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<T> {
      yield* source;
    },
  };
}

function createMapReader(source: Map<unknown, unknown>): SourceReader<readonly [unknown, unknown]> {
  return {
    shape: DEFAULT_SHAPES.map,
    singleUseMode: 'reusable',
    tryGetCount: () => source.size,
    tryGetAt: () => undefined,
    forEachWhile(sink: (item: readonly [unknown, unknown]) => boolean): void {
      for (const entry of source) {
        if (!sink(entry)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<readonly [unknown, unknown]> {
      yield* source;
    },
  };
}

function createSingleUseIteratorReader<T>(source: Iterator<T>): SourceReader<T> {
  let state: 'fresh' | 'consumed' = 'fresh';
  const claim = (): void => {
    if (state === 'consumed') {
      throw new SequenceConsumedError(MESSAGES.sequenceConsumed);
    }
    state = 'consumed';
  };
  return {
    shape: DEFAULT_SHAPES.iterator,
    singleUseMode: 'single-use',
    tryGetCount: () => undefined,
    tryGetAt: () => undefined,
    forEachWhile(sink: (item: T) => boolean): void {
      claim();
      let step = source.next();
      while (!step.done) {
        if (!sink(step.value)) {
          return;
        }
        step = source.next();
      }
    },
    *[Symbol.iterator](): Iterator<T> {
      claim();
      let step = source.next();
      while (!step.done) {
        yield step.value;
        step = source.next();
      }
    },
  };
}

function createGenericIterableReader<T>(source: Iterable<T>): SourceReader<T> {
  return {
    shape: DEFAULT_SHAPES.array,
    singleUseMode: 'reusable',
    tryGetCount: () => undefined,
    tryGetAt: () => undefined,
    forEachWhile(sink: (item: T) => boolean): void {
      for (const item of source) {
        if (!sink(item)) {
          return;
        }
      }
    },
    *[Symbol.iterator](): Iterator<T> {
      yield* source;
    },
  };
}

function isIteratorObject(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as { next?: unknown; [Symbol.iterator]?: unknown };
  if (typeof candidate.next !== 'function') {
    return false;
  }
  // Built-in Iterator subclasses and generators return themselves from [Symbol.iterator]().
  return typeof Iterator === 'function' && value instanceof Iterator;
}

function isIterable(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return typeof (value as { [Symbol.iterator]?: unknown })[Symbol.iterator] === 'function';
}

function isArrayLike(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const len = (value as { length?: unknown }).length;
  return typeof len === 'number' && Number.isInteger(len) && len >= 0;
}
