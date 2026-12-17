import type { Entry, Food, Nutrients, Profile, Recipe, Settings } from './types';

export const ZERO: Nutrients = { kcal: 0, p: 0, c: 0, f: 0, fib: null };

/** Nutrients for `grams` of a food whose values are given per 100 g. */
export function scale(per100: Nutrients, grams: number): Nutrients {
  const k = grams / 100;
  return {
    kcal: per100.kcal * k,
    p: per100.p * k,
    c: per100.c * k,
    f: per100.f * k,
    fib: per100.fib == null ? null : per100.fib * k,
  };
}

/** Sum of nutrients. Fibre stays null only if no part has a fibre value. */
export function sum(list: Nutrients[]): Nutrients {
  const out: Nutrients = { kcal: 0, p: 0, c: 0, f: 0, fib: null };
  for (const n of list) {
    out.kcal += n.kcal;
    out.p += n.p;
    out.c += n.c;
    out.f += n.f;
    if (n.fib != null) out.fib = (out.fib ?? 0) + n.fib;
  }
  return out;
}

export function entriesTotal(entries: Entry[]): Nutrients {
  return sum(entries.map((e) => e.n));
}

/** Total weight and nutrients of a recipe, and values per portion / per 100 g. */
export function recipeTotals(r: Pick<Recipe, 'items' | 'servings' | 'cookedWeight'>) {
  const total = sum(r.items.map((i) => scale(i.food.per100, i.grams)));
  const rawWeight = r.items.reduce((a, i) => a + i.grams, 0);
  const weight = r.cookedWeight && r.cookedWeight > 0 ? r.cookedWeight : rawWeight;
  const servings = r.servings > 0 ? r.servings : 1;
  const perServing: Nutrients = {
    kcal: total.kcal / servings,
    p: total.p / servings,
    c: total.c / servings,
    f: total.f / servings,
    fib: total.fib == null ? null : total.fib / servings,
  };
  const per100: Nutrients =
    weight > 0
      ? {
          kcal: (total.kcal / weight) * 100,
          p: (total.p / weight) * 100,
          c: (total.c / weight) * 100,
          f: (total.f / weight) * 100,
          fib: total.fib == null ? null : (total.fib / weight) * 100,
        }
      : { ...ZERO };
  return { total, perServing, per100, weight, servingWeight: weight / servings };
}

export function recipeToFood(r: Recipe): Food {
  const t = recipeTotals(r);
  return {
    key: `recipe:${r.id}`,
    source: 'recipe',
    name: r.name,
    sub: `Rezept · ${r.servings} ${r.servings === 1 ? 'Portion' : 'Portionen'}`,
    per100: t.per100,
    unit: 'g',
    portions: [{ label: '1 Portion', g: round1(t.servingWeight) }],
    estimated: r.items.some((i) => i.food.estimated),
  };
}

export const round1 = (x: number) => Math.round(x * 10) / 10;

// ---------- Energy needs ----------

export const ACTIVITY = [
  { v: 1.2, label: 'Kaum aktiv', hint: 'Sitzende Tätigkeit, kaum Sport' },
  { v: 1.375, label: 'Leicht aktiv', hint: '1–3× Sport pro Woche' },
  { v: 1.55, label: 'Mäßig aktiv', hint: '3–5× Sport pro Woche' },
  { v: 1.725, label: 'Sehr aktiv', hint: '6–7× Sport pro Woche' },
  { v: 1.9, label: 'Extrem aktiv', hint: 'Körperliche Arbeit + Training' },
];

export const MIN_KCAL = { female: 1200, male: 1500 } as const;

/** Basal metabolic rate after Mifflin-St Jeor (1990), validated for adults. */
export function bmr(p: Profile): number | null {
  if (!p.sex || !p.age || !p.height || !p.weight) return null;
  const base = 10 * p.weight + 6.25 * p.height - 5 * p.age;
  return p.sex === 'male' ? base + 5 : base - 161;
}

export interface GoalSuggestion {
  bmr: number;
  tdee: number;
  target: number;
  adjust: number;
  floored: boolean;
  note: string;
}

/**
 * Suggested daily energy target. Deliberately moderate:
 * - lose: −400 kcal/day (roughly 0.3–0.5 kg per week), never below max(BMR, 1200/1500 kcal)
 * - gain: +300 kcal/day
 * Returns null for people under 18: no automatic targets for minors.
 */
export function suggestGoal(p: Profile): GoalSuggestion | null {
  if (p.age != null && p.age < 18) return null;
  const b = bmr(p);
  if (b == null || !p.sex) return null;
  const tdee = b * p.activity;
  const adjust = p.goal === 'lose' ? -400 : p.goal === 'gain' ? 300 : 0;
  let target = tdee + adjust;
  const floor = Math.max(b, MIN_KCAL[p.sex]);
  let floored = false;
  if (p.goal === 'lose' && target < floor) {
    target = floor;
    floored = true;
  }
  target = Math.round(target / 10) * 10;
  const note =
    p.goal === 'lose'
      ? floored
        ? 'Das Defizit wurde begrenzt, damit dein Ziel nicht unter deinem Grundumsatz liegt.'
        : 'Moderates Defizit von etwa 400 kcal pro Tag.'
      : p.goal === 'gain'
        ? 'Moderater Überschuss von etwa 300 kcal pro Tag.'
        : 'Ziel entspricht deinem geschätzten Gesamtumsatz.';
  return { bmr: Math.round(b), tdee: Math.round(tdee), target, adjust, floored, note };
}

export function macroGoals(s: Pick<Settings, 'kcalGoal' | 'macroPct'>) {
  return {
    p: (s.kcalGoal * s.macroPct.p) / 100 / 4,
    c: (s.kcalGoal * s.macroPct.c) / 100 / 4,
    f: (s.kcalGoal * s.macroPct.f) / 100 / 9,
  };
}

// ---------- Formatting ----------

const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

export const fmt0 = (x: number) => nf0.format(Math.round(x) === 0 ? 0 : x);
export const fmt1 = (x: number) => nf1.format(Math.abs(x) < 0.05 ? 0 : x);
export const fmtG = (x: number) => (x >= 10 ? fmt0(x) : fmt1(x));

/** Parse a number typed with comma or dot. Returns NaN for empty/invalid input. */
export function parseNum(s: string): number {
  const t = s.trim().replace(/\s/g, '').replace(',', '.');
  if (!t || !/^-?\d*\.?\d+$/.test(t)) return NaN;
  return Number(t);
}
