import { performance } from 'node:perf_hooks';
import { $ } from '../src/core/index.ts';

const SIZE = 200_000;
const data: number[] = [];
for (let i = 0; i < SIZE; i++) {
  data.push(i);
}

const nativeStart = performance.now();
const nativeOut = data.filter((x) => (x & 1) === 0).map((x) => x * 3);
const nativeMs = performance.now() - nativeStart;

const linqStart = performance.now();
const linqOut = $(data).where((x) => (x & 1) === 0).select((x) => x * 3).$;
const linqMs = performance.now() - linqStart;

const takeStart = performance.now();
const takeNative = data.filter((x) => (x & 1) === 0).map((x) => x * 3).slice(0, 100);
const takeNativeMs = performance.now() - takeStart;

const takeLinqStart = performance.now();
const takeLinq = $(data).where((x) => (x & 1) === 0).select((x) => x * 3).take(100).$;
const takeLinqMs = performance.now() - takeLinqStart;

console.log(`Full pipeline (${String(nativeOut.length)} === ${String(linqOut.length)}): native ${nativeMs.toFixed(2)}ms | nodelinq ${linqMs.toFixed(2)}ms`);
console.log(`Early exit take(100) (${String(takeNative.length)} === ${String(takeLinq.length)}): native ${takeNativeMs.toFixed(2)}ms | nodelinq ${takeLinqMs.toFixed(2)}ms`);
