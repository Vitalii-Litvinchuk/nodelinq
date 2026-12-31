/**
 * Primary fakeapi.dev client (products, orders, users) with 15-minute localStorage caching
 * to respect the 100 req/h anonymous cap, and an honest offline fallback on network/429 errors.
 */

import { generateOrders } from './seed.ts';

export type DataOrigin = 'live' | 'cache' | 'fallback';

export interface ProductRecord {
  readonly id: number;
  readonly title: string;
  readonly category: string;
  readonly brand: string;
  readonly price: number;
  readonly rating: number;
  readonly availability: string;
}

export interface UserRecord {
  readonly id: number;
  readonly fullName: string;
  readonly email: string;
  readonly country: string;
  readonly city: string;
}

export interface OrderRecord {
  readonly id: number;
  readonly code: string;
  readonly user_id: number;
  readonly customer_name: string;
  readonly country_code: string;
  readonly category: string;
  readonly product_title: string;
  readonly status: string;
  readonly payment_method: string;
  readonly total_cents: number;
  readonly created_at: string;
}

export interface OpsDataset {
  readonly products: readonly ProductRecord[];
  readonly users: readonly UserRecord[];
  readonly orders: readonly OrderRecord[];
  readonly origin: DataOrigin;
  readonly syncedAt: string;
  readonly note: string;
}

interface CacheEnvelope {
  readonly savedAtMs: number;
  readonly limit: number;
  readonly products: readonly ProductRecord[];
  readonly users: readonly UserRecord[];
  readonly orders: readonly OrderRecord[];
}

const API_BASE = 'https://fakeapi.dev/api/v1';
const CACHE_KEY = 'nodelinq-ops-fakeapi-v1';
const CACHE_TTL_MS = 15 * 60 * 1000;

function readCache(limit: number): CacheEnvelope | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope;
    if (!parsed || typeof parsed.savedAtMs !== 'number' || Date.now() - parsed.savedAtMs > CACHE_TTL_MS) {
      return null;
    }
    if (parsed.limit !== limit) {
      return null;
    }
    if (!Array.isArray(parsed.products) || !Array.isArray(parsed.orders) || parsed.orders.length === 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(
  limit: number,
  products: readonly ProductRecord[],
  users: readonly UserRecord[],
  orders: readonly OrderRecord[],
): void {
  try {
    const payload: CacheEnvelope = { savedAtMs: Date.now(), limit, products, users, orders };
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/** Remove cached fakeapi.dev data from localStorage. */
export function clearOpsCache(): void {
  try {
    window.localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore private-mode errors.
  }
}

export type FetchMode = 'cached' | 'refresh';
export type PaginationState = 'more' | 'end';

type FetchListResult =
  | { readonly kind: 'ok'; readonly status: number; readonly items: Record<string, unknown>[] }
  | { readonly kind: 'err'; readonly status: number; readonly items: Record<string, unknown>[] };

type FetchJsonResult =
  | { readonly kind: 'ok'; readonly status: number; readonly body: unknown }
  | { readonly kind: 'err'; readonly status: number };

async function fetchPagedList(
  resource: string,
  targetCount: number,
  signal: AbortSignal,
): Promise<FetchListResult> {
  const perPage = Math.min(100, targetCount);
  const pages = Math.max(1, Math.ceil(targetCount / 100));
  const collected: Record<string, unknown>[] = [];
  for (let page = 1; page <= pages; page++) {
    const res = await fetchJson(`${API_BASE}/${resource}?page=${String(page)}&per_page=${String(perPage)}`, signal);
    if (res.kind === 'err') {
      return { kind: 'err', status: res.status, items: collected };
    }
    const batch = extractList(res.body);
    collected.push(...batch);
    if (batch.length < perPage || collected.length >= targetCount) {
      break;
    }
  }
  return { kind: 'ok', status: 200, items: collected.slice(0, targetCount) };
}

function extractList(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload as Record<string, unknown>[];
  }
  if (typeof payload === 'object' && payload !== null && 'data' in payload) {
    const inner = (payload as { data: unknown }).data;
    if (Array.isArray(inner)) {
      return inner as Record<string, unknown>[];
    }
  }
  return [];
}

async function fetchJson(url: string, signal: AbortSignal): Promise<FetchJsonResult> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    return { kind: 'err', status: response.status };
  }
  return { kind: 'ok', status: response.status, body: await response.json() };
}

function normalizeProduct(row: Record<string, unknown>, index: number): ProductRecord {
  const title =
    typeof row.title === 'string'
      ? row.title
      : typeof row.name === 'string'
        ? row.name
        : `Product #${String(index + 1)}`;
  const rawCategory = row.category;
  const category =
    typeof rawCategory === 'string'
      ? rawCategory
      : typeof rawCategory === 'object' && rawCategory !== null && 'name' in rawCategory
        ? String((rawCategory as { name: unknown }).name)
        : 'general';
  return {
    id: typeof row.id === 'number' ? row.id : index + 1,
    title,
    category,
    brand: typeof row.brand === 'string' ? row.brand : '—',
    price: typeof row.price === 'number' ? row.price : Number(row.price ?? 0) || 0,
    rating: typeof row.rating === 'number' ? row.rating : Number(row.rating ?? 0) || 0,
    availability: typeof row.availability === 'string' ? row.availability : 'in_stock',
  };
}

function normalizeUser(row: Record<string, unknown>, index: number): UserRecord {
  const first = typeof row.first_name === 'string' ? row.first_name : '';
  const last = typeof row.last_name === 'string' ? row.last_name : '';
  const fullName = `${first} ${last}`.trim() || (typeof row.name === 'string' ? row.name : `Customer #${String(index + 1)}`);
  const countryRaw = typeof row.country === 'string' ? row.country : 'US';
  return {
    id: typeof row.id === 'number' ? row.id : index + 1,
    fullName,
    email: typeof row.email === 'string' ? row.email : '',
    country: countryRaw.length === 2 ? countryRaw.toUpperCase() : countryRaw.slice(0, 12),
    city: typeof row.city === 'string' ? row.city : '',
  };
}

function hydrateOrders(
  rawOrders: readonly Record<string, unknown>[],
  users: readonly UserRecord[],
  products: readonly ProductRecord[],
): OrderRecord[] {
  const userMap = new Map<number, UserRecord>();
  for (let i = 0; i < users.length; i++) {
    userMap.set(users[i]!.id, users[i]!);
  }
  const productMap = new Map<number, ProductRecord>();
  for (let i = 0; i < products.length; i++) {
    productMap.set(products[i]!.id, products[i]!);
  }

  return rawOrders.map((row, idx) => {
    const id = typeof row.id === 'number' ? row.id : idx + 1;
    const userId = typeof row.user_id === 'number' ? row.user_id : (idx % Math.max(1, users.length)) + 1;
    const user = userMap.get(userId);
    const items = Array.isArray(row.items) ? (row.items as Record<string, unknown>[]) : [];
    const firstItem = items[0];
    const prodId = typeof firstItem?.product_id === 'number' ? firstItem.product_id : undefined;
    const prod = prodId !== undefined ? productMap.get(prodId) : products[idx % Math.max(1, products.length)];
    const rawAmount =
      typeof row.total_amount === 'number'
        ? row.total_amount
        : typeof row.total === 'number'
          ? row.total
          : Number(row.total_amount ?? row.total ?? 0) || 0;
    const createdRaw = typeof row.created_at === 'string' ? row.created_at.slice(0, 10) : '2026-12-01';
    const country = user?.country ?? (typeof row.country === 'string' ? row.country : 'US');

    return {
      id,
      code: typeof row.order_number === 'string' ? row.order_number : `ORD-${String(id).padStart(5, '0')}`,
      user_id: userId,
      customer_name: user?.fullName ?? `Customer #${String(userId)}`,
      country_code: country,
      category: prod?.category ?? 'general',
      product_title:
        (typeof firstItem?.title === 'string' ? firstItem.title : undefined) ?? prod?.title ?? 'Catalog item',
      status: typeof row.status === 'string' ? row.status : 'pending',
      payment_method: typeof row.payment_method === 'string' ? row.payment_method : 'card',
      total_cents: Math.round(rawAmount * 100),
      created_at: createdRaw,
    };
  });
}

function buildFallbackDataset(note: string): OpsDataset {
  const fallbackOrders = generateOrders(300);
  const categories = ['electronics', 'home', 'apparel', 'books', 'sports', 'tools'];
  const products: ProductRecord[] = Array.from({ length: 40 }, (_, i) => ({
    id: i + 1,
    title: `Fallback Item #${String(i + 1)}`,
    category: categories[i % categories.length]!,
    brand: 'Local',
    price: 25 + ((i * 37) % 350),
    rating: Number((3.6 + ((i * 7) % 14) / 10).toFixed(1)),
    availability: i % 7 === 0 ? 'low_stock' : 'in_stock',
  }));
  const orders: OrderRecord[] = fallbackOrders.map((r, i) => ({
    id: r.id,
    code: r.code,
    user_id: (i % 40) + 1,
    customer_name: `Offline User #${String((i % 40) + 1)}`,
    country_code: r.country_code,
    category: r.category,
    product_title: products[i % products.length]!.title,
    status: r.status === 'paid' ? 'delivered' : r.status,
    payment_method: i % 2 === 0 ? 'credit_card' : 'bank_transfer',
    total_cents: r.total_cents,
    created_at: r.created_at,
  }));
  return {
    products,
    users: [],
    orders,
    origin: 'fallback',
    syncedAt: new Date().toLocaleTimeString(),
    note,
  };
}

/** Load real products, users, and orders from fakeapi.dev with configurable size and 15-min cache. */
export async function loadOpsDataset(options: {
  readonly limit?: number;
  readonly mode?: FetchMode;
  readonly signal: AbortSignal;
}): Promise<OpsDataset> {
  const limit = Math.max(10, Math.min(200, options.limit ?? 100));
  if ((options.mode ?? 'cached') === 'cached') {
    const cached = readCache(limit);
    if (cached !== null) {
      return {
        products: cached.products,
        users: cached.users,
        orders: cached.orders,
        origin: 'cache',
        syncedAt: new Date(cached.savedAtMs).toLocaleTimeString(),
        note: `Loaded ${String(cached.orders.length)} orders from 15-min local cache.`,
      };
    }
  }

  try {
    const [prodRes, userRes, ordRes] = await Promise.all([
      fetchPagedList('products', limit, options.signal),
      fetchPagedList('users', limit, options.signal),
      fetchPagedList('orders', limit, options.signal),
    ]);

    if (prodRes.status === 429 || userRes.status === 429 || ordRes.status === 429) {
      return buildFallbackDataset('fakeapi.dev rate limit (HTTP 429) reached — showing offline fallback.');
    }
    if (prodRes.kind === 'err' || ordRes.kind === 'err') {
      return buildFallbackDataset(`fakeapi.dev unavailable (HTTP ${String(prodRes.kind === 'ok' ? ordRes.status : prodRes.status)}).`);
    }

    const products = prodRes.items.map(normalizeProduct);
    const users = userRes.kind === 'ok' ? userRes.items.map(normalizeUser) : [];
    const orders = hydrateOrders(ordRes.items, users, products);

    if (products.length === 0 || orders.length === 0) {
      return buildFallbackDataset('fakeapi.dev returned empty data — showing offline fallback.');
    }

    writeCache(limit, products, users, orders);
    return {
      products,
      users,
      orders,
      origin: 'live',
      syncedAt: new Date().toLocaleTimeString(),
      note: `Synced ${String(products.length)} products, ${String(orders.length)} orders, ${String(users.length)} users.`,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const reason = err instanceof Error ? err.message : 'network error';
    return buildFallbackDataset(`Offline (${reason}) — showing local fallback.`);
  }
}

/** Fetch one live page of orders from fakeapi.dev for @nodelinq/async cursor streaming. */
export async function fetchOrdersPage(
  page: number,
  perPage: number,
  signal: AbortSignal,
  users: readonly UserRecord[],
  products: readonly ProductRecord[],
): Promise<{ readonly orders: readonly OrderRecord[]; readonly pagination: PaginationState; readonly origin: DataOrigin }> {
  const response = await fetch(`${API_BASE}/orders?page=${String(page)}&per_page=${String(perPage)}`, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${String(response.status)}`);
  }
  const payload = (await response.json()) as { meta?: { has_more?: boolean } };
  const raw = extractList(payload);
  return {
    orders: hydrateOrders(raw, users, products),
    pagination: payload.meta?.has_more === true ? 'more' : 'end',
    origin: 'live',
  };
}

/** Format cents as USD currency string. */
export function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
