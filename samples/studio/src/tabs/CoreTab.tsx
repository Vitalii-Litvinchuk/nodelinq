import { createMemo, createSignal, For } from 'solid-js';
import { $, asEnumerable, Linq, NumericPolicy } from '@nodelinq/core';
import type { ProductRecord } from '../data/fakeapi.ts';
import { CodePlayground } from '../lib/CodePlayground.tsx';

export interface CoreTabProps {
  readonly products: readonly ProductRecord[];
}

export type ShapeDemoId = 'array' | 'string' | 'set' | 'map' | 'int32' | 'float32';

type Policy = (typeof NumericPolicy)[keyof typeof NumericPolicy];

const SHAPE_OPTIONS: readonly { readonly id: ShapeDemoId; readonly label: string }[] = [
  { id: 'array', label: 'Array' },
  { id: 'string', label: 'String' },
  { id: 'set', label: 'Set' },
  { id: 'map', label: 'Map' },
  { id: 'int32', label: 'Int32Array' },
  { id: 'float32', label: 'Float32Array' },
];

export function CoreTab(props: CoreTabProps) {
  const [search, setSearch] = createSignal('');
  const [category, setCategory] = createSignal('');
  const [sortBy, setSortBy] = createSignal<'price-desc' | 'price-asc' | 'rating-desc'>('price-desc');
  const [shapeId, setShapeId] = createSignal<ShapeDemoId>('array');
  const [numericPolicy, setNumericPolicy] = createSignal<Policy>('round');

  const categories = createMemo(() =>
    $(props.products)
      .select((p) => p.category)
      .distinct()
      .orderBy((c) => c)
      .toArray(),
  );

  const catalogView = createMemo(() => {
    const q = search().trim().toLowerCase();
    const cat = category();
    const sort = sortBy();

    const t0 = performance.now();
    let seq = $(props.products).where((p) => {
      if (cat !== '' && p.category !== cat) return false;
      if (q !== '' && !p.title.toLowerCase().includes(q) && !p.brand.toLowerCase().includes(q)) return false;
      return true;
    });

    const ordered =
      sort === 'price-asc'
        ? seq.orderBy((p) => p.price)
        : sort === 'rating-desc'
          ? seq.orderByDescending((p) => p.rating)
          : seq.orderByDescending((p) => p.price);

    const items = ordered.toArray();
    const priceSum = $(items).select((p) => p.price).sum();
    const ratingSum = $(items).select((p) => p.rating).sum();
    const elapsedMs = performance.now() - t0;

    return {
      items,
      avgPrice: items.length > 0 ? priceSum / items.length : 0,
      avgRating: items.length > 0 ? ratingSum / items.length : 0,
      elapsedMs,
    };
  });

  const shapeExample = createMemo(() => {
    const items = catalogView().items;
    const id = shapeId();
    if (id === 'array') {
      const top = $(items).select((p) => p.title).take(4).$;
      return { type: 'string[]', out: JSON.stringify(top, null, 2) };
    }
    if (id === 'string') {
      const sample = items[0]?.title ?? 'NodeLINQ Ops';
      const cleaned = asEnumerable(sample, { unit: 'grapheme' }).where((ch) => ch !== ' ').$;
      return { type: 'string (grapheme)', out: cleaned };
    }
    if (id === 'set') {
      const brands = new Set(items.map((p) => p.brand));
      const filtered = $(brands).where((b) => b !== '—').take(6).$;
      return { type: 'Set<string>', out: `Set { ${[...filtered].join(', ')} }` };
    }
    if (id === 'map') {
      const priceMap = new Map(items.slice(0, 8).map((p) => [p.title.slice(0, 22), p.price] as const));
      const premium = $(priceMap).where(([, price]) => price >= 50).$;
      return {
        type: 'Map<string, number>',
        out: [...premium.entries()].map(([k, v]) => `${k} => $${v.toFixed(2)}`).join('\n') || '(none >= $50)',
      };
    }
    if (id === 'int32') {
      const prices = new Int32Array(items.slice(0, 6).map((p) => Math.round(p.price)));
      const policy = numericPolicy();
      try {
        const taxed = $(prices).select((p) => p * 1.19).numeric(policy).$;
        return { type: `Int32Array (${policy})`, out: `[${Array.from(taxed).join(', ')}]` };
      } catch (err) {
        return { type: 'RangeError', out: err instanceof Error ? err.message : String(err) };
      }
    }
    const f32 = $(items.slice(0, 6).map((p) => p.price)).to(Float32Array, { strictFloat: 'warn' });
    return { type: 'Float32Array', out: `[${Array.from(f32).map((n) => n.toFixed(2)).join(', ')}]` };
  });

  return (
    <section id="panel-catalog" role="tabpanel" aria-labelledby="tab-catalog" class="tab-panel">
      <div class="tab-intro">
        <div>
          <h2>Catalog</h2>
          <p>Filter, sort, and summarize live products while preserving native JS collection shapes.</p>
        </div>
        <span class="pkg-name">@nodelinq/core</span>
      </div>

      <div class="split-grid">
        <div class="surface-panel">
          <div class="controls-row">
            <label class="field" style={{ flex: '1 1 180px' }}>
              <span>Search</span>
              <input
                type="text"
                placeholder="Product or brand…"
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
              />
            </label>
            <label class="field">
              <span>Category</span>
              <select value={category()} onChange={(e) => setCategory(e.currentTarget.value)}>
                <option value="">All ({categories().length})</option>
                <For each={categories()} keyed={(c) => c}>{(c) => <option value={c()}>{c()}</option>}</For>
              </select>
            </label>
            <label class="field">
              <span>Sort</span>
              <select value={sortBy()} onChange={(e) => setSortBy(e.currentTarget.value as 'price-desc' | 'price-asc' | 'rating-desc')}>
                <option value="price-desc">Price: High → Low</option>
                <option value="price-asc">Price: Low → High</option>
                <option value="rating-desc">Rating: High → Low</option>
              </select>
            </label>
          </div>

          <div class="metrics-strip">
            <div class="metric">
              <span class="metric-label">Matching</span>
              <span class="metric-value metric-accent">{catalogView().items.length}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Avg Price</span>
              <span class="metric-value">${catalogView().avgPrice.toFixed(2)}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Avg Rating</span>
              <span class="metric-value">{catalogView().avgRating.toFixed(2)}</span>
            </div>
            <div class="metric">
              <span class="metric-label">Compute</span>
              <span class="metric-value">{catalogView().elapsedMs.toFixed(2)} ms</span>
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Brand</th>
                  <th>Price</th>
                  <th>Rating</th>
                </tr>
              </thead>
              <tbody>
                <For each={catalogView().items.slice(0, 14)} keyed={(p) => p.id}>
                  {(p) => (
                    <tr>
                      <td>{p().title}</td>
                      <td>{p().category}</td>
                      <td>{p().brand}</td>
                      <td>${p().price.toFixed(2)}</td>
                      <td>{p().rating.toFixed(1)}</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </div>

        <div class="surface-panel">
          <p class="panel-label">Shape-Preserving Output</p>
          <div class="seg-group" role="group" aria-label="Output shape">
            <For each={SHAPE_OPTIONS} keyed={(opt) => opt.id}>
              {(opt) => (
                <button
                  type="button"
                  class="seg-btn"
                  aria-pressed={shapeId() === opt().id ? 'true' : 'false'}
                  onClick={() => setShapeId(opt().id)}
                >
                  {opt().label}
                </button>
              )}
            </For>
          </div>

          {shapeId() === 'int32' && (
            <div class="seg-group" role="group" aria-label="Numeric policy">
              <For each={['truncate', 'round', 'clamp', 'throw'] as const} keyed={(p) => p}>
                {(p) => (
                  <button
                    type="button"
                    class="seg-btn"
                    aria-pressed={numericPolicy() === p() ? 'true' : 'false'}
                    onClick={() => setNumericPolicy(p())}
                  >
                    {p()}
                  </button>
                )}
              </For>
            </div>
          )}

          <div class="metrics-strip">
            <div class="metric">
              <span class="metric-label">Preserved Type</span>
              <span class="metric-value metric-accent">{shapeExample().type}</span>
            </div>
          </div>
          <div class="output-box">{shapeExample().out}</div>
          <CodePlayground
            label="Try @nodelinq/core live (Ctrl+Enter)"
            initialCode={`// Available: $, asEnumerable, Linq, NumericPolicy, products
return $(products)
  .where((p) => p.price >= 50)
  .orderByDescending((p) => p.rating)
  .take(5)
  .select((p) => ({ title: p.title, price: p.price, rating: p.rating }))
  .$;`}
            scope={{ $, asEnumerable, Linq, NumericPolicy, products: props.products }}
          />
        </div>
      </div>
    </section>
  );
}
