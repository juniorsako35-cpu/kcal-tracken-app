// Open Food Facts (https://world.openfoodfacts.org) – free, open database of food products.
// Data is licensed under the Open Database License (ODbL); the app shows attribution.
import type { Food, Portion } from './types';

const FIELDS = [
  'code', 'product_name', 'product_name_de', 'product_name_en', 'generic_name_de', 'brands', 'nutriments',
  'serving_quantity', 'serving_size', 'quantity', 'product_quantity', 'product_quantity_unit', 'nutrition_data_per',
].join(',');

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_de?: string;
  product_name_en?: string;
  generic_name_de?: string;
  brands?: string;
  nutriments?: Record<string, unknown>;
  serving_quantity?: number | string;
  serving_size?: string;
  quantity?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  nutrition_data_per?: string;
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export type OffResult = { kind: 'ok'; food: Food } | { kind: 'not-found' } | { kind: 'no-nutrition'; name: string };

/** Convert an OFF product into a Food. Returns null when there is no usable energy value. */
export function offToFood(p: OffProduct): Food | null {
  const n = p.nutriments ?? {};
  let kcal = num(n['energy-kcal_100g']);
  let converted = false;
  if (kcal == null) {
    const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']); // energy_100g is in kJ
    if (kj != null) {
      kcal = kj / 4.184;
      converted = true;
    }
  }
  if (kcal == null || kcal > 950) return null; // nothing usable / implausible (> pure fat)
  const prot = num(n['proteins_100g']);
  const carb = num(n['carbohydrates_100g']);
  const fat = num(n['fat_100g']);
  const fib = num(n['fiber_100g']);
  const name = (p.product_name_de || p.product_name || p.product_name_en || p.generic_name_de || '').trim();
  if (!name) return null;
  const unit: 'g' | 'ml' =
    p.nutrition_data_per === '100ml' || (p.product_quantity_unit ?? '').toLowerCase() === 'ml' || /\d\s*(ml|cl|l)\b/i.test(p.quantity ?? '')
      ? 'ml'
      : 'g';
  const portions: Portion[] = [];
  const sq = num(p.serving_quantity);
  if (sq && sq > 0) portions.push({ label: `1 Portion${p.serving_size ? ` (${p.serving_size})` : ''}`, g: sq });
  const pq = num(p.product_quantity);
  if (pq && pq > 0 && pq <= 5000) portions.push({ label: `1 Packung${p.quantity ? ` (${p.quantity})` : ''}`, g: pq });
  return {
    key: `off:${p.code}`,
    source: 'off',
    name,
    sub: (p.brands ?? '').split(',')[0]?.trim() || 'Open Food Facts',
    per100: { kcal, p: prot ?? 0, c: carb ?? 0, f: fat ?? 0, fib },
    unit,
    portions,
    // Values are what the manufacturer/community entered; flag incomplete or converted ones.
    estimated: converted || prot == null || carb == null || fat == null,
    barcode: p.code,
  };
}

export async function offByBarcode(code: string, signal?: AbortSignal): Promise<OffResult> {
  const clean = code.replace(/\D/g, '');
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=${FIELDS}`, { signal });
  if (r.status === 404) return { kind: 'not-found' };
  if (!r.ok) throw new Error(`Open Food Facts antwortet mit ${r.status}`);
  const j = (await r.json()) as { status?: number; product?: OffProduct };
  if (j.status !== 1 || !j.product) return { kind: 'not-found' };
  const food = offToFood({ ...j.product, code: j.product.code || clean });
  if (!food) return { kind: 'no-nutrition', name: j.product.product_name_de || j.product.product_name || clean };
  return { kind: 'ok', food };
}

/**
 * Worldwide product search (products from every country, German names preferred).
 * OFF allows about 10 searches per minute, so the app searches on request or once per typing pause.
 */
export async function offSearch(q: string, signal?: AbortSignal): Promise<Food[]> {
  const url =
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&lc=de` +
    `&search_simple=1&action=process&json=1&page_size=30&sort_by=unique_scans_n&fields=${FIELDS}`;
  const r = await fetch(url, { signal });
  if (r.status === 429) throw new Error('Zu viele Suchanfragen – bitte kurz warten.');
  if (!r.ok) throw new Error(`Open Food Facts antwortet mit ${r.status}`);
  const j = (await r.json()) as { products?: OffProduct[] };
  const seen = new Set<string>();
  const out: Food[] = [];
  for (const p of j.products ?? []) {
    const f = offToFood(p);
    if (f && !seen.has(f.key)) {
      seen.add(f.key);
      out.push(f);
    }
  }
  return out;
}

/** EAN-13 / EAN-8 / UPC-A check digit validation. */
export function validBarcode(code: string): boolean {
  const d = code.replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(d.length)) return false;
  const digits = d.split('').map(Number);
  const check = digits.pop()!;
  let s = 0;
  digits.reverse().forEach((x, i) => (s += x * (i % 2 === 0 ? 3 : 1)));
  return (10 - (s % 10)) % 10 === check;
}
