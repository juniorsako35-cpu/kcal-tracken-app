import type { Food, Nutrients } from './types';

type Raw = [string, string, string, number, number, number, number, number, number | null, string, [string, number][]];
export interface RawDB {
  source: string;
  groups: string[];
  foods: Raw[];
}

interface Item {
  food: Food;
  de: string; // normalized German name
  hay: string; // normalized searchable text, padded with spaces
  hasDe: boolean;
  len: number;
  pref: string[]; // search words for which this food is the default hit
}

export interface FoodIndex {
  items: Item[];
  byKey: Map<string, Food>;
  source: string;
}

/** Lowercase, fold umlauts and accents, keep letters/digits/% only. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

const LIQUID_EN = /\b(milk|juice|beverages?|soymilk|kefir|beer|wine|water|coffee|tea|soda|drink|buttermilk|cream, fluid)\b/i;

export function buildIndex(raw: RawDB): FoodIndex {
  const items: Item[] = [];
  const byKey = new Map<string, Food>();
  for (const r of raw.foods) {
    const [ndb, de, en, group, kcal, p, c, f, fib, syn, portions] = r;
    const groupName = raw.groups[group] ?? '';
    const per100: Nutrients = { kcal, p, c, f, fib };
    const liquid = groupName === 'Getränke' || LIQUID_EN.test(en);
    const food: Food = {
      key: `usda:${ndb}`,
      source: 'usda',
      name: de || en,
      sub: de ? groupName : `${groupName} · englische Bezeichnung (USDA)`,
      per100,
      unit: liquid ? 'ml' : 'g',
      portions: portions.map(([label, g]) => ({ label, g })),
    };
    const nde = normalize(de);
    const pref = syn.split(' ').filter((w) => w.startsWith('*')).map((w) => normalize(w));
    items.push({
      food,
      de: nde,
      hay: ` ${nde} ${normalize(syn)} ${normalize(en)} `,
      hasDe: !!de,
      len: (de || en).length,
      pref,
    });
    byKey.set(food.key, food);
  }
  return { items, byKey, source: raw.source };
}

let loading: Promise<FoodIndex> | null = null;

export function loadFoods(): Promise<FoodIndex> {
  if (!loading) {
    loading = fetch(`${import.meta.env.BASE_URL}foods.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`foods.json ${r.status}`);
        return r.json() as Promise<RawDB>;
      })
      .then(buildIndex)
      .catch((e) => {
        loading = null;
        throw e;
      });
  }
  return loading;
}

export interface Scored {
  food: Food;
  score: number;
}

/** Search the local database. Every query word must match the start of a word. */
export function searchIndex(index: FoodIndex, q: string, limit = 40): Scored[] {
  const nq = normalize(q);
  if (!nq) return [];
  const toks = nq.split(' ');
  const out: Scored[] = [];
  for (const it of index.items) {
    let ok = true;
    for (const t of toks) {
      if (!it.hay.includes(' ' + t)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    let score = 0;
    if (it.hasDe) score += 100;
    if (it.de.startsWith(nq)) score += 60;
    else if (it.de.startsWith(toks[0])) score += 35;
    else if ((' ' + it.de).includes(' ' + toks[0])) score += 20;
    if (it.de === nq) score += 40;
    if (it.hay.includes(' ' + toks[0] + ' ')) score += 70; // whole word beats word prefix
    if (it.pref.includes(nq)) score += 120; // curated default for this word
    score -= it.len * 0.25;
    out.push({ food: it.food, score });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

/** Search any list of foods (custom foods, recipes, favourites) with the same rules. */
export function searchList(foods: Food[], q: string): Food[] {
  const nq = normalize(q);
  if (!nq) return foods;
  const toks = nq.split(' ');
  return foods.filter((f) => {
    const hay = ` ${normalize(f.name)} ${normalize(f.sub ?? '')} `;
    return toks.every((t) => hay.includes(' ' + t));
  });
}
