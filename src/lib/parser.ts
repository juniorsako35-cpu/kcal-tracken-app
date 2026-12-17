// Meal assistant: turns German free text into food items.
// Runs entirely on the device against the local USDA database (no cloud AI, no costs).
// Nutrient values always come from the database; only amounts can be estimates, and
// every estimate is flagged with a reason so the user can check it before saving.
import type { Food, Portion } from './types';
import { normalize, searchIndex, type FoodIndex } from './foods';

export interface ParsedItem {
  id: string;
  text: string; // the original fragment
  query: string; // what was searched
  food: Food | null;
  alternatives: Food[];
  grams: number;
  amountLabel: string;
  estimated: boolean;
  reasons: string[];
}

const NUMWORDS: Record<string, number> = {
  ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, eins: 1,
  zwei: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12,
  halb: 0.5, halbe: 0.5, halben: 0.5, halber: 0.5, halbes: 0.5,
  anderthalb: 1.5, eineinhalb: 1.5, viertel: 0.25,
};

type UnitKind = 'mass' | 'vol' | 'portion' | 'spoon';
interface UnitDef {
  kind: UnitKind;
  factor?: number; // grams (mass) or ml (vol) per unit
  portionWords?: RegExp; // matching USDA/OFF portion labels
  fallbackG?: number; // used when the food has no matching portion (estimate)
  label: string;
}

const UNITS: [RegExp, UnitDef][] = [
  [/^(kg|kilo|kilogramm)$/, { kind: 'mass', factor: 1000, label: 'kg' }],
  [/^(g|gr|gramm)$/, { kind: 'mass', factor: 1, label: 'g' }],
  [/^(l|liter)$/, { kind: 'vol', factor: 1000, label: 'l' }],
  [/^dl$/, { kind: 'vol', factor: 100, label: 'dl' }],
  [/^cl$/, { kind: 'vol', factor: 10, label: 'cl' }],
  [/^ml$/, { kind: 'vol', factor: 1, label: 'ml' }],
  [/^(el|essloffel|essl)$/, { kind: 'spoon', portionWords: /\bEL\b/, fallbackG: 15, label: 'EL' }],
  [/^(tl|teeloffel|teel)$/, { kind: 'spoon', portionWords: /\bTL\b/, fallbackG: 5, label: 'TL' }],
  [/^(scheibe|scheiben)$/, { kind: 'portion', portionWords: /Scheibe/, fallbackG: 30, label: 'Scheibe' }],
  [/^(tasse|tassen)$/, { kind: 'portion', portionWords: /Tasse/, fallbackG: 240, label: 'Tasse' }],
  [/^(glas|glaser)$/, { kind: 'portion', portionWords: /Glas/, fallbackG: 200, label: 'Glas' }],
  [/^(becher)$/, { kind: 'portion', portionWords: /Becher/, fallbackG: 150, label: 'Becher' }],
  [/^(dose|dosen)$/, { kind: 'portion', portionWords: /Dose/, fallbackG: 330, label: 'Dose' }],
  [/^(flasche|flaschen)$/, { kind: 'portion', portionWords: /Flasche/, fallbackG: 500, label: 'Flasche' }],
  [/^(portion|portionen)$/, { kind: 'portion', portionWords: /Portion/, fallbackG: 150, label: 'Portion' }],
  [/^(handvoll)$/, { kind: 'portion', fallbackG: 30, label: 'Handvoll' }],
  [/^(prise)$/, { kind: 'portion', fallbackG: 0.5, label: 'Prise' }],
  [/^(schuss)$/, { kind: 'portion', fallbackG: 10, label: 'Schuss' }],
  [/^(stuck|stk|st|x)$/, { kind: 'portion', label: 'Stück' }],
];

const STOP = new Set(
  'ich habe hab hatte heute gestern morgens mittags abends zum zur zu fruhstuck mittag mittagessen abendessen abend snack gegessen getrunken gefuttert noch dann danach und mit von vom aus der die das den dem des am im in auf ca circa etwa ungefahr so rund also meine mein meinen sowie plus dazu bisschen wenig etwas viel viele paar'.split(
    ' ',
  ),
);

const VAGUE: [RegExp, 'small' | 'large'][] = [
  [/\b(ein bisschen|ein wenig|ein paar|etwas|wenig|bisschen)\b/i, 'small'],
  [/\b(viel|eine menge|reichlich|gro(ss|ß)e portion)\b/i, 'large'],
];

const FAT_SAUCE = /(Fette & Öle|Suppen & Saucen|Gewürze)/;
const COOKED = /(gekocht|gegart|gebraten|gegrillt|gebacken|zubereitet)/i;
const COOKABLE = /(Getreide|Hülsenfrüchte|Gemüse|Geflügel|Rindfleisch|Schweinefleisch|Fisch|Lamm)/;

let n = 0;
const nid = () => `p${Date.now().toString(36)}${(n++).toString(36)}`;

/** Split a sentence into food fragments. */
export function splitFragments(text: string): string[] {
  return text
    .replace(/(\d),(\d)/g, '$1.$2') // decimal comma must not split a fragment ("0,5 l Milch")
    .replace(/\b(ich habe|ich hab|ich hatte)\b/gi, ' ')
    .split(/[,;\n+]|\bund\b|\bsowie\b|\bmit\b|\bdazu\b|\bplus\b|\bauch\b/i)
    .map((s) => s.trim())
    .filter((s) => /[a-zäöüß]/i.test(s));
}

const AMOUNT_RE =
  /(\d+(?:[.,]\d+)?|\b(?:ein(?:e[nmrs]?)?|eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|zwölf|halb(?:e[nrs]?)?|anderthalb|eineinhalb|viertel)\b)\s*(kg|kilo|kilogramm|g|gr|gramm|ml|cl|dl|l|liter|el|esslöffel|essl\.?|tl|teelöffel|teel\.?|stück|stk\.?|st\.?|x|scheiben?|tassen?|gläser|glas|becher|dosen?|flaschen?|portion(?:en)?|handvoll|prise|schuss)?(?![a-zäöüß])/i;

function findUnit(u: string | undefined): UnitDef | null {
  if (!u) return null;
  const nu = normalize(u.replace(/\.$/, ''));
  for (const [re, def] of UNITS) if (re.test(nu)) return def;
  return null;
}

const BIG = /Tasse|EL|TL|oz|lb|Packung|liter|quart|gallon|pint|Flasche|Dose|Becher|Glas/;

function pickPortion(portions: Portion[], re?: RegExp, liquid = false): Portion | null {
  if (re) return portions.find((p) => re.test(p.label)) ?? null;
  if (liquid) {
    // a drink: one cup / glass (about 240 ml); never a quart or a bottle by default
    return portions.find((p) => /^1 (Tasse|Glas|Portion)\b/.test(p.label) && p.g >= 150 && p.g <= 400) ?? null;
  }
  // a "piece": prefer medium, then explicit piece/portion, then anything not a large container or measure
  return (
    portions.find((p) => /\bmittel\b/.test(p.label)) ??
    portions.find((p) => /Stück|Portion|Scheibe|\bgroß\b|\bklein\b/.test(p.label)) ??
    portions.find((p) => !BIG.test(p.label)) ??
    null
  );
}

/** Find the best food for a query, preferring cooked variants for things usually eaten cooked. */
const PREP_WORDS = /^(gebraten|gebratene[nmrs]?|gekocht|gekochte[nmrs]?|gegrillt|gegrillte[nmrs]?|gegart|gegarte[nmrs]?|gebacken|gebackene[nmrs]?|gedunstet|gedunstete[nmrs]?|frittiert|frittierte[nmrs]?|geschmort|frisch|frische[nmrs]?|warm|warme[nmrs]?|kalt|kalte[nmrs]?|roh|rohe[nmrs]?|lecker|leckere[nmrs]?|klein|kleine[nmrs]?|gross|grosse[nmrs]?)$/;

function lookup(index: FoodIndex, rawQuery: string, wantsRaw: boolean): { food: Food | null; alts: Food[]; note?: string } {
  // Preparation words describe the food but are not part of its name ("Lachs gebraten" -> "Lachs").
  const words0 = normalize(rawQuery).split(' ');
  const wantsCooked = words0.some((w) => PREP_WORDS.test(w) && !/^(roh|frisch|warm|kalt|lecker|klein|gross)/.test(w));
  const query = words0.filter((w) => !PREP_WORDS.test(w)).join(' ') || rawQuery;
  let res = searchIndex(index, query, 12);
  if (!res.length) {
    // try single words, longest first (e.g. "erdbeeren vom markt" -> "erdbeeren")
    const words = query.split(' ').filter((w) => w.length > 2).sort((a, b) => b.length - a.length);
    for (const w of words) {
      res = searchIndex(index, w, 12);
      if (!res.length && w.length > 4) res = searchIndex(index, w.replace(/(en|n|e|s)$/, ''), 12); // crude plural
      if (res.length) break;
    }
  }
  const foods = res.map((r) => r.food);
  if (!foods.length) return { food: null, alts: [] };
  let best = foods[0];
  let note: string | undefined;
  const top = foods.filter((f) => f.name.split(',')[0] === best.name.split(',')[0]);
  if (!wantsRaw && /\broh\b/.test(best.name) && (wantsCooked || COOKABLE.test(best.sub ?? ''))) {
    const cooked = top.find((f) => COOKED.test(f.name));
    if (cooked) {
      best = cooked;
      if (!wantsCooked) note = 'Annahme: gegartes Gewicht – bei Rohgewicht bitte ändern';
    }
  } else if (wantsRaw) {
    const raw = top.find((f) => /\broh\b/.test(f.name));
    if (raw) best = raw;
  }
  const alts = foods.filter((f) => f !== best).slice(0, 5);
  return { food: best, alts, note };
}

export function parseMeal(text: string, index: FoodIndex): ParsedItem[] {
  const out: ParsedItem[] = [];
  for (const frag of splitFragments(text)) {
    let rest = frag;
    let count: number | null = null;
    let unit: UnitDef | null = null;
    const m = AMOUNT_RE.exec(rest);
    if (m) {
      const raw = m[1].toLowerCase();
      count = NUMWORDS[raw] ?? Number(raw.replace(',', '.'));
      unit = findUnit(m[2]);
      rest = (rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length)).trim();
    }
    let vague: 'small' | 'large' | null = null;
    for (const [re, kind] of VAGUE) {
      if (re.test(rest)) {
        vague = kind;
        rest = rest.replace(re, ' ');
      }
    }
    const wantsRaw = /\broh(e|en|er|es)?\b/i.test(rest);
    const query = normalize(rest)
      .split(' ')
      .filter((w) => w && !STOP.has(w) && !(w in NUMWORDS))
      .join(' ');
    if (!query) continue;

    const { food, alts, note } = lookup(index, query, wantsRaw);
    const reasons: string[] = [];
    let grams = 100;
    let amountLabel = '100 g';
    let estimated = false;

    if (unit?.kind === 'mass' && count != null) {
      grams = count * unit.factor!;
      amountLabel = `${fmt(count)} ${unit.label}`;
    } else if (unit?.kind === 'vol' && count != null) {
      grams = count * unit.factor!;
      amountLabel = `${fmt(count)} ${unit.label}`;
      if (food && food.unit !== 'ml') reasons.push('1 ml ≈ 1 g angenommen');
    } else if (food && count != null && (unit?.kind === 'portion' || unit?.kind === 'spoon' || !unit)) {
      const portion = pickPortion(food.portions, unit?.portionWords, !unit && food.unit === 'ml');
      if (portion) {
        grams = count * portion.g;
        amountLabel = `${fmt(count)} × ${portion.label.replace(/^1 /, '')}`;
        reasons.push(`Standardportion: ${portion.label} = ${fmt(portion.g)} g`);
        estimated = true;
      } else if (unit?.fallbackG) {
        grams = count * unit.fallbackG;
        amountLabel = `${fmt(count)} ${unit.label}`;
        reasons.push(`Menge geschätzt: 1 ${unit.label} ≈ ${fmt(unit.fallbackG)} g`);
        estimated = true;
      } else if (food.unit === 'ml') {
        grams = count * 250;
        amountLabel = `${fmt(count)} × Glas`;
        reasons.push('Menge geschätzt: 1 Glas/Tasse ≈ 250 ml');
        estimated = true;
      } else {
        grams = count * 100;
        amountLabel = `${fmt(grams)} g`;
        reasons.push('Keine Portionsgröße bekannt – 100 g pro Stück angenommen');
        estimated = true;
      }
    } else if (vague) {
      const isFat = FAT_SAUCE.test(food?.sub ?? '');
      grams = vague === 'small' ? (isFat ? 10 : 80) : isFat ? 30 : 250;
      amountLabel = `${fmt(grams)} g`;
      reasons.push(`Menge geschätzt („${vague === 'small' ? 'etwas' : 'viel'}“ ≈ ${fmt(grams)} g)`);
      estimated = true;
    } else if (food) {
      const portion = pickPortion(food.portions, undefined, food.unit === 'ml');
      if (portion) {
        grams = portion.g;
        amountLabel = portion.label;
        reasons.push(`Keine Menge angegeben – Standardportion ${portion.label} angenommen`);
      } else {
        reasons.push('Keine Menge angegeben – 100 g angenommen');
      }
      estimated = true;
    }
    if (note) reasons.push(note);
    if (!food) reasons.push('Kein passendes Lebensmittel gefunden');
    out.push({
      id: nid(),
      text: frag,
      query,
      food,
      alternatives: alts,
      grams: Math.round(grams * 10) / 10,
      amountLabel,
      estimated,
      reasons,
    });
  }
  return out;
}

function fmt(x: number) {
  return (Math.round(x * 10) / 10).toString().replace('.', ',');
}
