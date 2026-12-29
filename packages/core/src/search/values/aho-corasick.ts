/**
 * Hybrid multi-substring search:
 * - <= 16 needles: escaped linear alternation RegExp (no RegExp subclassing, no shared lastIndex)
 * - > 16 needles: flat Int32Array CSR Aho-Corasick automaton (0 heap objects per trie node)
 */

import type { SearchValues, StringSearchOptions } from './contracts.ts';

const REGEXP_ALTERNATION_THRESHOLD = 16;

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface FlatAhoCorasick {
  readonly ignoreCase: boolean;
  readonly indexOfFirst: (text: string, start: number) => number;
  readonly indexOfLast: (text: string, endInclusive: number) => number;
  readonly indexOfFirstExcept: (text: string, start: number) => number;
  readonly indexOfLastExcept: (text: string, endInclusive: number) => number;
}

function buildFlatAhoCorasick(needles: readonly string[], ignoreCase: boolean): FlatAhoCorasick {
  let maxNodes = 2;
  for (let i = 0; i < needles.length; i++) {
    maxNodes += needles[i]!.length;
  }

  const headEdge = new Int32Array(maxNodes).fill(-1);
  const fail = new Int32Array(maxNodes);
  const matchLen = new Int32Array(maxNodes);
  const edgeCode = new Int32Array(maxNodes);
  const edgeTarget = new Int32Array(maxNodes);
  const edgeNext = new Int32Array(maxNodes).fill(-1);

  let nodeCount = 1;
  let edgeCount = 0;

  const findEdge = (node: number, code: number): number => {
    let e = headEdge[node]!;
    while (e !== -1) {
      if (edgeCode[e] === code) {
        return edgeTarget[e]!;
      }
      e = edgeNext[e]!;
    }
    return -1;
  };

  for (let i = 0; i < needles.length; i++) {
    const raw = ignoreCase ? needles[i]!.toLowerCase() : needles[i]!;
    let cur = 0;
    for (let j = 0; j < raw.length; j++) {
      const code = raw.charCodeAt(j);
      let next = findEdge(cur, code);
      if (next === -1) {
        next = nodeCount++;
        const e = edgeCount++;
        edgeCode[e] = code;
        edgeTarget[e] = next;
        edgeNext[e] = headEdge[cur]!;
        headEdge[cur] = e;
      }
      cur = next;
    }
    if (raw.length > matchLen[cur]!) {
      matchLen[cur] = raw.length;
    }
  }

  // Build BFS failure links with a preallocated typed queue
  const queue = new Int32Array(nodeCount);
  let qHead = 0;
  let qTail = 0;

  let rootEdge = headEdge[0]!;
  while (rootEdge !== -1) {
    const child = edgeTarget[rootEdge]!;
    fail[child] = 0;
    queue[qTail++] = child;
    rootEdge = edgeNext[rootEdge]!;
  }

  while (qHead < qTail) {
    const state = queue[qHead++]!;
    let e = headEdge[state]!;
    while (e !== -1) {
      const code = edgeCode[e]!;
      const target = edgeTarget[e]!;
      let f = fail[state]!;
      let nextFail = findEdge(f, code);
      while (f !== 0 && nextFail === -1) {
        f = fail[f]!;
        nextFail = findEdge(f, code);
      }
      const resolvedFail = nextFail === -1 ? 0 : nextFail;
      fail[target] = resolvedFail;
      if (matchLen[resolvedFail]! > matchLen[target]!) {
        matchLen[target] = matchLen[resolvedFail]!;
      }
      queue[qTail++] = target;
      e = edgeNext[e]!;
    }
  }

  const normalizedNeedles = ignoreCase ? needles.map((s) => s.toLowerCase()) : needles;

  const step = (state: number, code: number): number => {
    let s = state;
    let next = findEdge(s, code);
    while (s !== 0 && next === -1) {
      s = fail[s]!;
      next = findEdge(s, code);
    }
    return next === -1 ? 0 : next;
  };

  const hasNeedleAt = (src: string, pos: number): boolean => {
    let cur = 0;
    for (let i = pos; i < src.length; i++) {
      cur = findEdge(cur, src.charCodeAt(i));
      if (cur === -1) {
        return false;
      }
      if (matchLen[cur]! > 0) {
        return true;
      }
    }
    return false;
  };

  return {
    ignoreCase,
    indexOfFirst(text: string, start: number): number {
      const src = ignoreCase ? text.toLowerCase() : text;
      let state = 0;
      let bestStart = -1;
      for (let i = start; i < src.length; i++) {
        state = step(state, src.charCodeAt(i));
        const len = matchLen[state]!;
        if (len > 0) {
          const hit = i - len + 1;
          if (hit >= start && (bestStart === -1 || hit < bestStart)) {
            // Multiple needles can end at i with different start positions; verify earliest start
            let earliest = hit;
            for (let k = 0; k < normalizedNeedles.length; k++) {
              const cand = normalizedNeedles[k]!;
              const candStart = i - cand.length + 1;
              if (candStart >= start && candStart < earliest && src.startsWith(cand, candStart)) {
                earliest = candStart;
              }
            }
            bestStart = earliest;
            break;
          }
        }
      }
      return bestStart;
    },
    indexOfLast(text: string, endInclusive: number): number {
      const src = ignoreCase ? text.toLowerCase() : text;
      let lastStart = -1;
      let state = 0;
      for (let i = 0; i <= endInclusive; i++) {
        state = step(state, src.charCodeAt(i));
        if (matchLen[state]! > 0) {
          for (let k = 0; k < normalizedNeedles.length; k++) {
            const cand = normalizedNeedles[k]!;
            const candStart = i - cand.length + 1;
            if (candStart >= 0 && candStart <= endInclusive && candStart > lastStart && src.startsWith(cand, candStart)) {
              lastStart = candStart;
            }
          }
        }
      }
      return lastStart;
    },
    indexOfFirstExcept(text: string, start: number): number {
      const src = ignoreCase ? text.toLowerCase() : text;
      for (let i = start; i < src.length; i++) {
        if (!hasNeedleAt(src, i)) {
          return i;
        }
      }
      return -1;
    },
    indexOfLastExcept(text: string, endInclusive: number): number {
      const src = ignoreCase ? text.toLowerCase() : text;
      for (let i = endInclusive; i >= 0; i--) {
        if (!hasNeedleAt(src, i)) {
          return i;
        }
      }
      return -1;
    },
  };
}

/** Build hybrid multi-substring SearchValues<string>. */
export function createStringSearchValuesImpl(
  needles: Iterable<string>,
  options?: StringSearchOptions,
): SearchValues<string> {
  if (needles === null || needles === undefined) {
    throw new TypeError('SearchValues needles cannot be null or undefined.');
  }
  const ignoreCase = options?.comparison === 'ordinalIgnoreCase';
  const dedup = new Set<string>();
  let hasEmptyNeedle = false;
  for (const n of needles) {
    if (n.length === 0) {
      hasEmptyNeedle = true;
    } else {
      dedup.add(ignoreCase ? n.toLowerCase() : n);
    }
  }

  const list = Array.from(dedup).sort((a, b) => b.length - a.length);

  if (hasEmptyNeedle) {
    return {
      contains: () => true,
      indexOfAny: (input: string, startIndex?: number): number => {
        if (input.length === 0) return startIndex === undefined || startIndex === 0 ? 0 : -1;
        const start = startIndex ?? 0;
        if (start < 0 || start >= input.length) throw new RangeError('startIndex is out of range.');
        return start;
      },
      indexOfAnyExcept: () => -1,
      lastIndexOfAny: (input: string, startIndex?: number): number => {
        if (input.length === 0) return 0;
        const start = startIndex ?? input.length - 1;
        if (start < 0 || start >= input.length) throw new RangeError('startIndex is out of range.');
        return start;
      },
      lastIndexOfAnyExcept: () => -1,
    };
  }

  if (list.length === 0) {
    return {
      contains: () => false,
      indexOfAny: () => -1,
      indexOfAnyExcept: (input: string, startIndex?: number): number => {
        if (input.length === 0) return -1;
        const start = startIndex ?? 0;
        if (start < 0 || start >= input.length) throw new RangeError('startIndex is out of range.');
        return start;
      },
      lastIndexOfAny: () => -1,
      lastIndexOfAnyExcept: (input: string, startIndex?: number): number => {
        if (input.length === 0) return -1;
        const start = startIndex ?? input.length - 1;
        if (start < 0 || start >= input.length) throw new RangeError('startIndex is out of range.');
        return start;
      },
    };
  }

  if (list.length <= REGEXP_ALTERNATION_THRESHOLD) {
    const pattern = list.map(escapeRegExpLiteral).join('|');
    const re = new RegExp(pattern, ignoreCase ? 'i' : '');

    const indexOfAny = (input: string, startIndex?: number): number => {
      if (input.length === 0) return -1;
      const start = startIndex ?? 0;
      if (!Number.isSafeInteger(start) || start < 0 || start >= input.length) {
        throw new RangeError('startIndex is out of range.');
      }
      const slice = start === 0 ? input : input.slice(start);
      const match = re.exec(slice);
      return match === null ? -1 : start + match.index;
    };

    const lastIndexOfAny = (input: string, startIndex?: number): number => {
      if (input.length === 0) return -1;
      const end = startIndex ?? input.length - 1;
      if (!Number.isSafeInteger(end) || end < 0 || end >= input.length) {
        throw new RangeError('startIndex is out of range.');
      }
      const src = ignoreCase ? input.toLowerCase() : input;
      let best = -1;
      for (let i = 0; i < list.length; i++) {
        const needle = list[i]!;
        const idx = src.lastIndexOf(needle, end);
        if (idx > best) {
          best = idx;
        }
      }
      return best;
    };

    const startsAnyAt = (src: string, pos: number): boolean => {
      for (let i = 0; i < list.length; i++) {
        if (src.startsWith(list[i]!, pos)) {
          return true;
        }
      }
      return false;
    };

    return {
      contains: (input: string): boolean => indexOfAny(input, 0) !== -1,
      indexOfAny,
      indexOfAnyExcept: (input: string, startIndex?: number): number => {
        if (input.length === 0) return -1;
        const start = startIndex ?? 0;
        if (!Number.isSafeInteger(start) || start < 0 || start >= input.length) {
          throw new RangeError('startIndex is out of range.');
        }
        const src = ignoreCase ? input.toLowerCase() : input;
        for (let i = start; i < src.length; i++) {
          if (!startsAnyAt(src, i)) return i;
        }
        return -1;
      },
      lastIndexOfAny,
      lastIndexOfAnyExcept: (input: string, startIndex?: number): number => {
        if (input.length === 0) return -1;
        const end = startIndex ?? input.length - 1;
        if (!Number.isSafeInteger(end) || end < 0 || end >= input.length) {
          throw new RangeError('startIndex is out of range.');
        }
        const src = ignoreCase ? input.toLowerCase() : input;
        for (let i = end; i >= 0; i--) {
          if (!startsAnyAt(src, i)) return i;
        }
        return -1;
      },
    };
  }

  const ac = buildFlatAhoCorasick(list, ignoreCase);

  const indexOfAny = (input: string, startIndex?: number): number => {
    if (input.length === 0) return -1;
    const start = startIndex ?? 0;
    if (!Number.isSafeInteger(start) || start < 0 || start >= input.length) {
      throw new RangeError('startIndex is out of range.');
    }
    return ac.indexOfFirst(input, start);
  };

  return {
    contains: (input: string): boolean => indexOfAny(input, 0) !== -1,
    indexOfAny,
    indexOfAnyExcept: (input: string, startIndex?: number): number => {
      if (input.length === 0) return -1;
      const start = startIndex ?? 0;
      if (!Number.isSafeInteger(start) || start < 0 || start >= input.length) {
        throw new RangeError('startIndex is out of range.');
      }
      return ac.indexOfFirstExcept(input, start);
    },
    lastIndexOfAny: (input: string, startIndex?: number): number => {
      if (input.length === 0) return -1;
      const end = startIndex ?? input.length - 1;
      if (!Number.isSafeInteger(end) || end < 0 || end >= input.length) {
        throw new RangeError('startIndex is out of range.');
      }
      return ac.indexOfLast(input, end);
    },
    lastIndexOfAnyExcept: (input: string, startIndex?: number): number => {
      if (input.length === 0) return -1;
      const end = startIndex ?? input.length - 1;
      if (!Number.isSafeInteger(end) || end < 0 || end >= input.length) {
        throw new RangeError('startIndex is out of range.');
      }
      return ac.indexOfLastExcept(input, end);
    },
  };
}
