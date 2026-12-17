import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildIndex, searchIndex, normalize, type RawDB } from '../foods';
import { parseMeal, splitFragments } from '../parser';
import { scale, sum, recipeTotals, suggestGoal, macroGoals, parseNum, bmr } from '../nutrition';
import { offToFood, validBarcode } from '../off';
import { addDays, rangeKeys, fromKey, toKey } from '../date';

const index = buildIndex(JSON.parse(readFileSync('public/foods.json', 'utf8')) as RawDB);
const get = (k: string) => index.byKey.get(k)!;

describe('nutrition math', () => {
  it('scales 250 g chicken breast correctly (USDA 05062: 120 kcal, 22.5 P, 0 C, 2.62→2.6 F)', () => {
    const n = scale(get('usda:05062').per100, 250);
    expect(n.kcal).toBeCloseTo(300, 6);
    expect(n.p).toBeCloseTo(56.25, 6);
    expect(n.c).toBe(0);
    expect(n.f).toBeCloseTo(6.5, 6);
  });
  it('sums and keeps fibre null only when unknown', () => {
    expect(sum([{ kcal: 1, p: 1, c: 1, f: 1, fib: null }, { kcal: 2, p: 0, c: 0, f: 0, fib: null }]).fib).toBeNull();
    const s = sum([{ kcal: 100, p: 1, c: 2, f: 3, fib: 1 }, { kcal: 50.5, p: 0.5, c: 0, f: 0, fib: null }]);
    expect(s).toEqual({ kcal: 150.5, p: 1.5, c: 2, f: 3, fib: 1 });
  });
  it('recipe per serving and per 100 g', () => {
    const rice = get('usda:20045'); // 130 kcal/100g
    const chicken = get('usda:05747');
    const r = recipeTotals({ servings: 2, cookedWeight: null, items: [{ food: rice, grams: 300, amountLabel: '' }, { food: chicken, grams: 200, amountLabel: '' }] });
    const expected = 3 * rice.per100.kcal + 2 * chicken.per100.kcal;
    expect(r.total.kcal).toBeCloseTo(expected, 6);
    expect(r.perServing.kcal).toBeCloseTo(expected / 2, 6);
    expect(r.per100.kcal).toBeCloseTo((expected / 500) * 100, 6);
    expect(r.servingWeight).toBe(250);
    const cooked = recipeTotals({ servings: 2, cookedWeight: 400, items: [{ food: rice, grams: 300, amountLabel: '' }, { food: chicken, grams: 200, amountLabel: '' }] });
    expect(cooked.per100.kcal).toBeCloseTo((expected / 400) * 100, 6);
  });
  it('macro goals from percentages', () => {
    expect(macroGoals({ kcalGoal: 2000, macroPct: { p: 20, c: 50, f: 30 } })).toEqual({ p: 100, c: 250, f: 2000 * 0.3 / 9 });
  });
  it('parses German decimal input', () => {
    expect(parseNum('12,5')).toBe(12.5);
    expect(parseNum(' 250 ')).toBe(250);
    expect(Number.isNaN(parseNum(''))).toBe(true);
    expect(Number.isNaN(parseNum('abc'))).toBe(true);
  });
});

describe('energy goals', () => {
  const adult = { sex: 'male' as const, age: 30, height: 180, weight: 80, activity: 1.55, goal: 'maintain' as const };
  it('Mifflin-St Jeor', () => {
    expect(bmr(adult)).toBe(10 * 80 + 6.25 * 180 - 5 * 30 + 5); // 1780
    expect(bmr({ ...adult, sex: 'female' })).toBe(10 * 80 + 6.25 * 180 - 5 * 30 - 161);
  });
  it('moderate deficit with floor', () => {
    const g = suggestGoal({ ...adult, goal: 'lose' })!;
    expect(g.tdee).toBe(Math.round(1780 * 1.55));
    expect(g.target).toBe(Math.round((1780 * 1.55 - 400) / 10) * 10);
    const small = suggestGoal({ sex: 'female', age: 60, height: 150, weight: 45, activity: 1.2, goal: 'lose' })!;
    expect(small.target).toBeGreaterThanOrEqual(1200);
    expect(small.target).toBeGreaterThanOrEqual(small.bmr - 10);
    expect(small.floored).toBe(true);
  });
  it('no automatic goal for minors', () => {
    expect(suggestGoal({ ...adult, age: 16, goal: 'lose' })).toBeNull();
  });
});

describe('search', () => {
  it('normalizes umlauts', () => expect(normalize('Hähnchenbrust Größe')).toBe('hahnchenbrust grosse'));
  it('finds Hähnchenbrust first', () => {
    const r = searchIndex(index, 'Hähnchenbrust');
    expect(r[0].food.name).toMatch(/^Hähnchenbrust/);
  });
  it('finds via synonym and partial word', () => {
    expect(searchIndex(index, 'möhre')[0].food.name).toMatch(/Karotte/);
    expect(searchIndex(index, 'haferfl')[0].food.name).toBe('Haferflocken');
    expect(searchIndex(index, 'banane')[0].food.name).toBe('Banane, roh');
  });
  it('finds German bakery items', () => {
    expect(searchIndex(index, 'brötchen')[0].food.name).toBe('Brötchen / Kaiserbrötchen (Weizen)');
    expect(searchIndex(index, 'berliner')[0].food.name).toBe('Berliner / Krapfen (Marmelade)');
    expect(searchIndex(index, 'zimtschnecke')[0].food.name).toMatch(/^Zimtschnecke/);
    expect(searchIndex(index, 'apfelstrudel')[0].food.name).toBe('Apfelstrudel');
    expect(searchIndex(index, 'streuselkuchen')[0].food.name).toMatch(/^Streuselkuchen/);
    expect(searchIndex(index, 'knäckebrot')[0].food.name).toMatch(/^Knäckebrot/);
  });
  it('also finds English-only USDA foods', () => {
    expect(searchIndex(index, 'quinoa').length).toBeGreaterThan(0);
    expect(searchIndex(index, 'avocado oil').length).toBeGreaterThan(0);
  });
});

describe('meal assistant', () => {
  it('splits fragments', () => {
    expect(splitFragments('Ich habe 200 g Hähnchenbrust, 150 g Reis und etwas Gemüse gegessen.')).toEqual([
      '200 g Hähnchenbrust', '150 g Reis', 'etwas Gemüse gegessen.',
    ]);
  });
  it('parses the example from the brief', () => {
    const items = parseMeal('Ich habe 200 g Hähnchenbrust, 150 g Reis und etwas Gemüse gegessen.', index);
    expect(items).toHaveLength(3);
    const [a, b, c] = items;
    expect(a.food?.name).toMatch(/Hähnchenbrust/);
    expect(a.grams).toBe(200);
    expect(a.estimated).toBe(false);
    expect(b.food?.name).toBe('Reis, weiß, gekocht');
    expect(b.grams).toBe(150);
    expect(c.food?.name).toMatch(/Gemüse/);
    expect(c.estimated).toBe(true);
    expect(c.reasons.join(' ')).toMatch(/geschätzt/);
  });
  it('handles counts, units and words', () => {
    const items = parseMeal('2 Eier, eine Banane, 1 EL Olivenöl, 0,5 l Milch, 3 Scheiben Vollkornbrot', index);
    expect(items.map((i) => i.food?.name)).toEqual(['Ei, roh', 'Banane, roh', 'Olivenöl', 'Vollmilch 3,5 %', 'Vollkornbrot (Weizen)']);
    expect(items[0].grams).toBe(88); // 2 × medium egg (USDA: 44 g)
    expect(items[1].grams).toBe(118); // 1 medium banana
    expect(items[2].grams).toBeGreaterThan(10);
    expect(items[2].grams).toBeLessThan(16);
    expect(items[3].grams).toBe(500);
    expect(items[4].estimated).toBe(true);
  });
  it('respects "roh"', () => {
    const [i] = parseMeal('200g rohe Hähnchenbrust', index);
    expect(i.food?.name).toBe('Hähnchenbrust, roh');
  });
  it('ignores preparation words and prefers the cooked variant', () => {
    const [i] = parseMeal('100g Lachs gebraten', index);
    expect(i.food?.name).toBe('Lachs (Zucht), gegart');
  });
  it('uses a cup/glass for drinks, never a quart', () => {
    const items = parseMeal('Milch und ein Kaffee und ein Bier', index);
    for (const it of items) {
      expect(it.grams).toBeGreaterThanOrEqual(150);
      expect(it.grams).toBeLessThanOrEqual(400);
      expect(it.estimated).toBe(true);
    }
  });
  it('flags unknown foods', () => {
    const [i] = parseMeal('100 g Xyzzyquark', index);
    expect(i.food).toBeNull();
  });
});

describe('open food facts mapping', () => {
  it('maps a product with kcal', () => {
    const f = offToFood({ code: '123', product_name: 'Test', brands: 'Marke, X', nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 }, serving_quantity: 15, serving_size: '15 g' })!;
    expect(f.per100.kcal).toBe(539);
    expect(f.sub).toBe('Marke');
    expect(f.portions[0]).toEqual({ label: '1 Portion (15 g)', g: 15 });
    expect(f.estimated).toBe(false);
  });
  it('converts kJ and flags it', () => {
    const f = offToFood({ code: '1', product_name: 'X', nutriments: { energy_100g: 418.4, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } })!;
    expect(f.per100.kcal).toBeCloseTo(100, 6);
    expect(f.estimated).toBe(true);
  });
  it('rejects products without energy', () => {
    expect(offToFood({ code: '1', product_name: 'X', nutriments: {} })).toBeNull();
  });
  it('validates EAN check digits', () => {
    expect(validBarcode('3017624010701')).toBe(true);
    expect(validBarcode('3017624010702')).toBe(false);
    expect(validBarcode('40084107')).toBe(true);
  });
});

describe('dates', () => {
  it('local date keys', () => {
    expect(toKey(fromKey('2026-03-29'))).toBe('2026-03-29'); // DST change in Europe
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(rangeKeys('2026-01-02', 3)).toEqual(['2025-12-31', '2026-01-01', '2026-01-02']);
  });
});
