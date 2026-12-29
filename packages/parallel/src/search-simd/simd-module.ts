/**
 * Real Wasm SIMD v128 (i8x16.swizzle nibble LUT) byte SearchValues with transparent
 * Uint32Array(8) scalar fallback for short spans (< threshold) or non-SIMD runtimes.
 * Lazy-compiled strictly inside async createSimdByteSearchValues() (require(esm)-safe).
 */

import type { SimdByteSearchValues, SimdSearchOptions } from './contracts.ts';

interface WasmMemoryLike {
  readonly buffer: ArrayBuffer;
  grow(deltaPages: number): number;
}

interface WasmInstanceLike {
  readonly exports: Record<string, unknown>;
}

interface WasmHost {
  readonly WebAssembly?: {
    validate(bytes: Uint8Array): boolean;
    compile(bytes: Uint8Array): Promise<object>;
    Memory: new (desc: { readonly initial: number }) => WasmMemoryLike;
    Instance: new (mod: object, imports: Record<string, unknown>) => WasmInstanceLike;
  };
}

const DEFAULT_SIMD_THRESHOLD_BYTES = 4096;
const DATA_OFFSET = 1024;
const WASM_PAGE_BYTES = 65_536;

// Static ~135-byte Wasm SIMD v128 nibble-LUT scanner: f(ptr: i32, end: i32, lutBase: i32) -> i32
const SIMD_WASM_BYTES = /* @__PURE__ */ new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x08, 0x01, 0x60, 0x03, 0x7f, 0x7f, 0x7f, 0x01, 0x7f,
  0x02, 0x0a, 0x01, 0x03, 0x65, 0x6e, 0x76, 0x01, 0x6d, 0x02, 0x00, 0x01,
  0x03, 0x02, 0x01, 0x00,
  0x07, 0x05, 0x01, 0x01, 0x66, 0x00, 0x00,
  0x0a, 0x84, 0x01, 0x01, 0x81, 0x01, 0x02, 0x03, 0x7b, 0x01, 0x7f,
  0x02, 0x40, 0x03, 0x40,
  0x20, 0x00, 0x41, 0x10, 0x6a, 0x20, 0x01, 0x4b, 0x0d, 0x01,
  0x20, 0x00, 0xfd, 0x00, 0x00, 0x00, 0x21, 0x03,
  0x20, 0x03, 0x41, 0x0f, 0xfd, 0x0f, 0xfd, 0x4e, 0x21, 0x04,
  0x20, 0x03, 0x41, 0x04, 0xfd, 0x6d, 0x21, 0x05,
  0x20, 0x02, 0xfd, 0x00, 0x00, 0x00, 0x20, 0x04, 0xfd, 0x0e,
  0x41, 0xc0, 0x00, 0xfd, 0x00, 0x00, 0x00, 0x20, 0x05, 0xfd, 0x0e, 0xfd, 0x4e,
  0x20, 0x02, 0xfd, 0x00, 0x00, 0x10, 0x20, 0x04, 0xfd, 0x0e,
  0x41, 0xd0, 0x00, 0xfd, 0x00, 0x00, 0x00, 0x20, 0x05, 0xfd, 0x0e, 0xfd, 0x4e,
  0xfd, 0x50,
  0x41, 0x00, 0xfd, 0x0f, 0xfd, 0x24, 0xfd, 0x64, 0x22, 0x06,
  0x45, 0x04, 0x40, 0x05, 0x20, 0x00, 0x20, 0x06, 0x68, 0x6a, 0x0f, 0x0b,
  0x20, 0x00, 0x41, 0x10, 0x6a, 0x21, 0x00, 0x0c, 0x00,
  0x0b, 0x0b,
  0x41, 0x7f, 0x0b,
]);

let compiledSimdModulePromise: Promise<object | undefined> | undefined;

async function getSimdModule(): Promise<object | undefined> {
  if (compiledSimdModulePromise !== undefined) {
    return compiledSimdModulePromise;
  }
  compiledSimdModulePromise = (async () => {
    try {
      const wasm = (globalThis as unknown as WasmHost).WebAssembly;
      if (wasm === undefined || !wasm.validate(SIMD_WASM_BYTES)) {
        return undefined;
      }
      return await wasm.compile(SIMD_WASM_BYTES);
    } catch {
      return undefined;
    }
  })();
  return compiledSimdModulePromise;
}

function validateStartIndex(startIndex: number | undefined, length: number): number {
  if (startIndex === undefined) return 0;
  if (!Number.isSafeInteger(startIndex) || startIndex < 0 || startIndex >= length) {
    throw new RangeError('startIndex is out of range.');
  }
  return startIndex;
}

/**
 * Lazily instantiate a Wasm SIMD v128 byte searcher (or automatic JS Uint32Array(8) fallback).
 */
/* @__NO_SIDE_EFFECTS__ */
export async function createSimdByteSearchValues(
  bytes: Iterable<number>,
  options?: SimdSearchOptions,
): Promise<SimdByteSearchValues> {
  const threshold = options?.simdThresholdBytes ?? DEFAULT_SIMD_THRESHOLD_BYTES;
  if (!Number.isSafeInteger(threshold) || threshold < 0) {
    throw new RangeError('simdThresholdBytes must be a non-negative safe integer.');
  }

  const bitset = new Uint32Array(8);
  let hasAny = false;
  for (const b of bytes) {
    if (!Number.isInteger(b) || b < 0 || b > 255) {
      throw new RangeError(`Byte value must be in 0..255 (received ${String(b)}).`);
    }
    hasAny = true;
    bitset[b >>> 5]! |= 1 << (b & 31);
  }

  const hasByte = (b: number): boolean => (bitset[b >>> 5]! & (1 << (b & 31))) !== 0;

  let simdFn: ((ptr: number, end: number, lutBase: number) => number) | undefined;
  let simdMem: WasmMemoryLike | undefined;
  let simdU8: Uint8Array | undefined;

  if (options?.disableWasm !== true) {
    const wasm = (globalThis as unknown as WasmHost).WebAssembly;
    const mod = await getSimdModule();
    if (mod !== undefined && wasm !== undefined) {
      try {
        simdMem = new wasm.Memory({ initial: 2 });
        const inst = new wasm.Instance(mod, { env: { m: simdMem } });
        simdFn = inst.exports['f'] as (ptr: number, end: number, lutBase: number) => number;
        simdU8 = new Uint8Array(simdMem.buffer);
        for (let i = 0; i < 8; i++) {
          simdU8[64 + i] = 1 << i;
          simdU8[80 + 8 + i] = 1 << i;
        }
        for (let b = 0; b < 256; b++) {
          if (hasByte(b)) {
            const lo = b & 0x0f;
            const hi = b >>> 4;
            if (hi < 8) simdU8[lo]! |= 1 << hi;
            else simdU8[16 + lo]! |= 1 << (hi - 8);
          }
        }
        for (let i = 0; i < 32; i++) {
          simdU8[32 + i] = (~simdU8[i]!) & 0xff;
        }
      } catch {
        simdFn = undefined;
      }
    }
  }

  const simdActive = simdFn !== undefined;

  const scanForwardSimd = (input: Uint8Array, start: number, lutBase: number): number => {
    const span = input.length - start;
    if (!simdActive || simdMem === undefined || simdU8 === undefined || simdFn === undefined || span < threshold) {
      return -2;
    }
    const neededBytes = DATA_OFFSET + span;
    if (neededBytes > simdU8.length) {
      const missingPages = Math.ceil((neededBytes - simdU8.length) / WASM_PAGE_BYTES);
      simdMem.grow(missingPages);
      simdU8 = new Uint8Array(simdMem.buffer);
    }
    const slice = start === 0 ? input : input.subarray(start);
    simdU8.set(slice, DATA_OFFSET);
    const alignedEnd = DATA_OFFSET + (span & ~15);
    const hit = simdFn(DATA_OFFSET, alignedEnd, lutBase);
    if (hit !== -1) {
      return start + (hit - DATA_OFFSET);
    }
    const tailStart = start + (span & ~15);
    for (let i = tailStart; i < input.length; i++) {
      const matched = hasByte(input[i]!);
      if (lutBase === 0 ? matched : !matched) {
        return i;
      }
    }
    return -1;
  };

  const indexOfAny = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n);
    if (!hasAny) return -1;
    const simdHit = scanForwardSimd(input, start, 0);
    if (simdHit !== -2) return simdHit;
    for (let i = start; i < n; i++) {
      if (hasByte(input[i]!)) return i;
    }
    return -1;
  };

  const indexOfAnyExcept = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const start = validateStartIndex(startIndex, n);
    if (!hasAny) return start;
    const simdHit = scanForwardSimd(input, start, 32);
    if (simdHit !== -2) return simdHit;
    for (let i = start; i < n; i++) {
      if (!hasByte(input[i]!)) return i;
    }
    return -1;
  };

  const lastIndexOfAny = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const end = startIndex === undefined ? n - 1 : validateStartIndex(startIndex, n);
    if (!hasAny) return -1;
    for (let i = end; i >= 0; i--) {
      if (hasByte(input[i]!)) return i;
    }
    return -1;
  };

  const lastIndexOfAnyExcept = (input: Uint8Array, startIndex?: number): number => {
    const n = input.length;
    if (n === 0) return -1;
    const end = startIndex === undefined ? n - 1 : validateStartIndex(startIndex, n);
    if (!hasAny) return end;
    for (let i = end; i >= 0; i--) {
      if (!hasByte(input[i]!)) return i;
    }
    return -1;
  };

  return {
    simdActive,
    simdThresholdBytes: threshold,
    contains(value: number | Uint8Array): boolean {
      if (!hasAny) return false;
      if (typeof value === 'number') {
        if (!Number.isInteger(value) || value < 0 || value > 255) return false;
        return hasByte(value);
      }
      return indexOfAny(value, 0) !== -1;
    },
    indexOfAny,
    indexOfAnyExcept,
    lastIndexOfAny,
    lastIndexOfAnyExcept,
  };
}
