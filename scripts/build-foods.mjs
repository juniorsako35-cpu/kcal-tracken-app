// Builds public/foods.json from the official USDA National Nutrient Database
// for Standard Reference, Legacy Release 28 (public domain, U.S. Government work).
// Source files: FOOD_DES.txt, NUT_DATA.txt, WEIGHT.txt, FD_GROUP.txt in scripts/sr28/.
// Values are copied unchanged (per 100 g edible portion). Nothing is estimated here.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GERMAN } from './german-names.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(here, 'sr28', f), 'latin1');
const rows = (f) =>
  src(f)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => l.split('^').map((x) => x.replace(/^~|~$/g, '')));

const GROUPS_DE = {
  '0100': 'Milchprodukte & Eier', '0200': 'Gewürze & Kräuter', '0300': 'Babynahrung',
  '0400': 'Fette & Öle', '0500': 'Geflügel', '0600': 'Suppen & Saucen',
  '0700': 'Wurst & Aufschnitt', '0800': 'Frühstückscerealien', '0900': 'Obst & Säfte',
  '1000': 'Schweinefleisch', '1100': 'Gemüse', '1200': 'Nüsse & Samen',
  '1300': 'Rindfleisch', '1400': 'Getränke', '1500': 'Fisch & Meeresfrüchte',
  '1600': 'Hülsenfrüchte', '1700': 'Lamm, Kalb & Wild', '1800': 'Backwaren',
  '1900': 'Süßwaren', '2000': 'Getreide & Nudeln', '2100': 'Fast Food',
  '2200': 'Fertiggerichte', '2500': 'Snacks', '3500': 'Traditionelle Gerichte',
  '3600': 'Restaurantgerichte',
};
// Explicit order: Object.keys() would move integer-like keys such as '1000' to the front.
const groupKeys = ['0100','0200','0300','0400','0500','0600','0700','0800','0900','1000','1100','1200','1300','1400','1500','1600','1700','1800','1900','2000','2100','2200','2500','3500','3600'];

const NUT = { '208': 'k', '203': 'p', '205': 'c', '204': 'f', '291': 'b', '269': 's' };
const nut = new Map();
for (const [id, nid, val] of rows('NUT_DATA.txt')) {
  const key = NUT[nid];
  if (!key) continue;
  if (!nut.has(id)) nut.set(id, {});
  nut.get(id)[key] = Number(val);
}

// Portion labels: translate the common English words, drop size explanations in parentheses.
const WORDS = [
  [/\bfl oz\b/g, 'fl oz'], [/\bcups?\b/g, 'Tasse'], [/\btbsp\b/g, 'EL'], [/\btsp\b/g, 'TL'],
  [/\bslices?\b/g, 'Scheibe'], [/\bextra large\b/g, 'sehr groß'], [/\blarge\b/g, 'groß'],
  [/\bmedium\b/g, 'mittel'], [/\bextra small\b/g, 'sehr klein'], [/\bsmall\b/g, 'klein'], [/\bpieces?\b/g, 'Stück'],
  [/\bservings?\b/g, 'Portion'], [/\bfruit\b/g, 'Frucht'], [/\bcontainer\b/g, 'Becher'],
  [/\bpackage\b/g, 'Packung'], [/\bstick\b/g, 'Stange'], [/\bpat\b/g, 'Stückchen'],
  [/\bclove\b/g, 'Zehe'], [/\bleaf\b/g, 'Blatt'], [/\bleaves\b/g, 'Blätter'],
  [/\bspear\b/g, 'Stange'], [/\bbar\b/g, 'Riegel'], [/\bcan\b/g, 'Dose'], [/\bbottle\b/g, 'Flasche'],
  [/\bsandwich\b/g, 'Sandwich'], [/\bitem\b/g, 'Stück'], [/\begg\b/g, 'Ei'], [/\bwhole\b/g, 'ganz'],
  [/\bchopped\b/g, 'gehackt'], [/\bberries\b/g, 'Beeren'], [/\bstalks?\b/g, 'Stiel'], [/\bfloweret\b/g, 'Röschen'], [/\bnlea serving\b/gi, 'Portion'], [/\bmashed\b/g, 'püriert'], [/\bunits?\b/g, 'Stück'], [/\bnuggets?\b/g, 'Nugget'], [/\bwedges?\b/g, 'Spalte'], [/\bstrips?\b/g, 'Streifen'], [/\bpatty\b/g, 'Patty'], [/\bfillet\b/g, 'Filet'], [/\bbreast\b/g, 'Brust'], [/\bthigh\b/g, 'Schenkel'], [/\bdrumstick\b/g, 'Unterschenkel'], [/\bglass\b/g, 'Glas'], [/\bbowl\b/g, 'Schüssel'], [/\bscoop\b/g, 'Kugel'], [/\bcookie\b/g, 'Keks'], [/\bmuffin\b/g, 'Muffin'], [/\bpizza\b/g, 'Pizza'], [/\bpie\b/g, 'Kuchen'], [/\bcake\b/g, 'Kuchen'], [/\bsliced\b/g, 'geschnitten'], [/\bdiced\b/g, 'gewürfelt'],
  [/\bshredded\b/g, 'geraspelt'], [/\bcooked\b/g, 'gekocht'], [/\braw\b/g, 'roh'],
];
function portionLabel(amount, unit) {
  let u = unit.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, de] of WORDS) u = u.replace(re, de);
  const a = Number(amount);
  const am = Number.isInteger(a) ? String(a) : String(a).replace('.', ',');
  return `${am} ${u}`.trim();
}
const weights = new Map();
for (const [id, , amount, unit, grams] of rows('WEIGHT.txt')) {
  const g = Number(grams);
  if (!g || g <= 0) continue;
  if (!weights.has(id)) weights.set(id, []);
  const list = weights.get(id);
  if (list.length < 6) list.push([portionLabel(amount, unit), Math.round(g * 10) / 10]);
}

const german = new Map(GERMAN.map(([id, de, syn]) => [id, { de, syn }]));
const r1 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10) / 10);

const out = [];
let missingKcal = 0;
for (const [id, grp, longDesc] of rows('FOOD_DES.txt')) {
  if (grp === '0300') continue; // baby food: not useful here
  const n = nut.get(id) || {};
  if (n.k == null) { missingKcal++; continue; } // never invent an energy value
  const g = german.get(id);
  out.push([
    id,
    g ? g.de : '',
    longDesc,
    groupKeys.indexOf(grp),
    Math.round(n.k),
    r1(n.p ?? 0),
    r1(n.c ?? 0),
    r1(n.f ?? 0),
    r1(n.b ?? null),
    g ? g.syn : '',
    weights.get(id) || [],
  ]);
}
// German-named foods first so they rank higher by default.
out.sort((a, b) => (a[1] ? 0 : 1) - (b[1] ? 0 : 1));

const missingGerman = GERMAN.filter(([id]) => !out.find((o) => o[0] === id));
if (missingGerman.length) {
  console.error('German names without SR28 match:', missingGerman);
  process.exit(1);
}

const pub = join(here, '..', 'public');
mkdirSync(pub, { recursive: true });
writeFileSync(
  join(pub, 'foods.json'),
  JSON.stringify({
    source: 'USDA National Nutrient Database for Standard Reference, Legacy Release 28 (2016). Public domain.',
    fields: ['ndb', 'nameDe', 'nameEn', 'group', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'synonyms', 'portions'],
    groups: groupKeys.map((k) => GROUPS_DE[k]),
    foods: out,
  }),
);
console.log(`foods.json: ${out.length} foods (${GERMAN.length} German names), skipped ${missingKcal} without energy value`);
