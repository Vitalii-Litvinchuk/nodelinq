/**
 * Fallback global TypeScript prototype augmentations for `@nodelinq/core/bridge-linq`.
 * Uses `.linq` instead of `.$` when another library already declares `.$`.
 */

import type {
  ArrayShape,
  AsEnumerableOptions,
  BigIntTypedShape,
  BufferShape,
  FloatTypedShape,
  IntegerTypedSeq,
  IteratorShape,
  MapShape,
  ReadonlyArrayShape,
  ReadonlyMapShape,
  ReadonlySetShape,
  Seq,
  SetShape,
  StringShape,
  TypedShape,
} from '../contracts/linq.types.ts';

declare global {
  interface Array<T> {
    asEnumerable(): Seq<T, ArrayShape>;
    readonly linq: Seq<T, ArrayShape>;
  }

  interface ReadonlyArray<T> {
    asEnumerable(): Seq<T, ReadonlyArrayShape>;
    readonly linq: Seq<T, ReadonlyArrayShape>;
  }

  interface String {
    asEnumerable(options?: AsEnumerableOptions): Seq<string, StringShape>;
    readonly linq: Seq<string, StringShape>;
  }

  interface Set<T> {
    asEnumerable(): Seq<T, SetShape>;
    readonly linq: Seq<T, SetShape>;
  }

  interface ReadonlySet<T> {
    asEnumerable(): Seq<T, ReadonlySetShape>;
    readonly linq: Seq<T, ReadonlySetShape>;
  }

  interface Map<K, V> {
    asEnumerable(): Seq<readonly [K, V], MapShape>;
    readonly linq: Seq<readonly [K, V], MapShape>;
  }

  interface ReadonlyMap<K, V> {
    asEnumerable(): Seq<readonly [K, V], ReadonlyMapShape>;
    readonly linq: Seq<readonly [K, V], ReadonlyMapShape>;
  }

  interface IteratorObject<T, TReturn, TNext> {
    asEnumerable(): Seq<T, IteratorShape>;
    readonly linq: Seq<T, IteratorShape>;
  }

  interface Int8Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Int8Array<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Int8Array<TArrayBuffer>>;
  }

  interface Uint8Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Uint8Array<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Uint8Array<TArrayBuffer>>;
  }

  interface Uint8ClampedArray<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Uint8ClampedArray<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Uint8ClampedArray<TArrayBuffer>>;
  }

  interface Int16Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Int16Array<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Int16Array<TArrayBuffer>>;
  }

  interface Uint16Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Uint16Array<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Uint16Array<TArrayBuffer>>;
  }

  interface Int32Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Int32Array<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Int32Array<TArrayBuffer>>;
  }

  interface Uint32Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Uint32Array<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Uint32Array<TArrayBuffer>>;
  }

  interface Float16Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): Seq<number, FloatTypedShape<Float16Array<TArrayBuffer>>>;
    readonly linq: Seq<number, FloatTypedShape<Float16Array<TArrayBuffer>>>;
  }

  interface Float32Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): Seq<number, FloatTypedShape<Float32Array<TArrayBuffer>>>;
    readonly linq: Seq<number, FloatTypedShape<Float32Array<TArrayBuffer>>>;
  }

  interface Float64Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): Seq<number, FloatTypedShape<Float64Array<TArrayBuffer>>>;
    readonly linq: Seq<number, FloatTypedShape<Float64Array<TArrayBuffer>>>;
  }

  interface BigInt64Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): Seq<bigint, BigIntTypedShape<BigInt64Array<TArrayBuffer>>>;
    readonly linq: Seq<bigint, BigIntTypedShape<BigInt64Array<TArrayBuffer>>>;
  }

  interface BigUint64Array<TArrayBuffer extends ArrayBufferLike> {
    asEnumerable(): Seq<bigint, BigIntTypedShape<BigUint64Array<TArrayBuffer>>>;
    readonly linq: Seq<bigint, BigIntTypedShape<BigUint64Array<TArrayBuffer>>>;
  }

  interface Buffer<TArrayBuffer extends ArrayBufferLike = ArrayBufferLike> {
    asEnumerable(): IntegerTypedSeq<number, Buffer<TArrayBuffer>>;
    readonly linq: IntegerTypedSeq<number, Buffer<TArrayBuffer>>;
  }
}

export {};
