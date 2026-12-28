import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { $ } from '@nodelinq/core';
import { createLiveCollection, createLiveParam } from '../src/index.ts';

interface FuzzRow {
  id: number;
  score: number | null | undefined;
  active: boolean;
  label: string;
}

describe('@nodelinq/live property-based fuzz oracle vs @nodelinq/core', () => {
  it('matches full @nodelinq/core recompute after every step across 500 random mutations', () => {
    let seed = 0xcafe2026;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    const collection = createLiveCollection<FuzzRow, number>((r) => r.id);
    const minScore = createLiveParam(-5);
    const onlyActive = createLiveParam(false);

    const view = collection
      .live()
      .withParam('minScore', minScore)
      .withParam('onlyActive', onlyActive)
      .where((r, p) => {
        if (p.onlyActive && !r.active) {
          return false;
        }
        return typeof r.score === 'number' && !Number.isNaN(r.score) ? r.score >= p.minScore : true;
      })
      .orderByDescending((r) => r.score)
      .skip(1)
      .take(12)
      .select((r) => `${String(r.id)}:${r.label}`)
      .build();

    const makeScore = (): number | null | undefined => {
      const pick = Math.floor(rand() * 10);
      if (pick === 0) return Number.NaN;
      if (pick === 1) return null;
      if (pick === 2) return undefined;
      return Math.floor(rand() * 20) - 5;
    };

    const computeOracle = (): string[] => {
      const ms = minScore.get();
      const oa = onlyActive.get();
      return $([...collection.values()])
        .where((r) => {
          if (oa && !r.active) return false;
          return typeof r.score === 'number' && !Number.isNaN(r.score) ? r.score >= ms : true;
        })
        .orderByDescending((r) => r.score)
        .thenBy((r) => r.id)
        .skip(1)
        .take(12)
        .select((r) => `${String(r.id)}:${r.label}`).$;
    };

    for (let step = 0; step < 500; step++) {
      const op = Math.floor(rand() * 6);
      const id = Math.floor(rand() * 60);
      if (op === 0 || op === 1) {
        collection.set({
          id,
          score: makeScore(),
          active: rand() > 0.4,
          label: `s${String(step)}`,
        });
      } else if (op === 2) {
        collection.patch(id, { score: makeScore(), active: rand() > 0.5 });
      } else if (op === 3) {
        collection.delete(id);
      } else if (op === 4) {
        collection.batch(() => {
          for (let j = 0; j < 4; j++) {
            const bid = Math.floor(rand() * 60);
            if (rand() > 0.35) {
              collection.set({ id: bid, score: makeScore(), active: rand() > 0.5, label: `b${String(step)}_${String(j)}` });
            } else {
              collection.delete(bid);
            }
          }
        });
      } else {
        if (rand() > 0.5) {
          minScore.set(Math.floor(rand() * 12) - 4);
        } else {
          onlyActive.set(!onlyActive.get());
        }
      }

      assert.deepEqual([...view.snapshot()], computeOracle(), `Oracle mismatch at step ${String(step)}`);
    }
    view[Symbol.dispose]();
  });
});
