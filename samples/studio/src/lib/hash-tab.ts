/**
 * Minimal hash-based navigation (#catalog..#grid) for clean GitHub Pages routing.
 */

export type TabId = 'catalog' | 'orders' | 'sql' | 'live' | 'workers' | 'lint' | 'grid';

export interface TabMeta {
  readonly id: TabId;
  readonly step: number;
  readonly label: string;
  readonly pkg: string;
}

export const SHOWCASE_TABS: readonly TabMeta[] = [
  { id: 'catalog', step: 1, label: 'Catalog', pkg: '@nodelinq/core' },
  { id: 'orders', step: 2, label: 'Orders', pkg: '@nodelinq/async' },
  { id: 'sql', step: 3, label: 'SQL', pkg: '@nodelinq/queryable' },
  { id: 'live', step: 4, label: 'Live', pkg: '@nodelinq/live' },
  { id: 'workers', step: 5, label: 'Workers', pkg: '@nodelinq/parallel' },
  { id: 'lint', step: 6, label: 'Lint', pkg: '@nodelinq/eslint-plugin' },
  { id: 'grid', step: 7, label: 'Grid', pkg: '@nodelinq/grid' },
];

const VALID_IDS = new Set<string>(SHOWCASE_TABS.map((t) => t.id));

/** Parse the current URL hash into a valid navigation tab id. */
export function readHashTab(): TabId {
  const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  return VALID_IDS.has(raw) ? (raw as TabId) : 'catalog';
}

/** Update the URL hash without reloading the page. */
export function writeHashTab(id: TabId): void {
  if (window.location.hash !== `#${id}`) {
    window.history.replaceState(null, '', `#${id}`);
  }
}
