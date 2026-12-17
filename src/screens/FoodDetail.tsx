import { useMemo, useState } from 'react';
import { Sheet, Segmented } from '../components/ui';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { MEALS, type Food, type MealId } from '../lib/types';
import { fmt0, fmt1, fmtG, parseNum, scale } from '../lib/nutrition';

export interface AmountResult {
  grams: number;
  amountLabel: string;
  meal: MealId;
}

export const SOURCE_LABEL: Record<Food['source'], string> = {
  usda: 'USDA',
  off: 'Open Food Facts',
  custom: 'Eigene Angabe',
  recipe: 'Rezept',
};

export function SourceBadges({ food }: { food: Food }) {
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      <span className="badge src">{SOURCE_LABEL[food.source]}</span>
      {food.estimated && <span className="badge est">Schätzung / unvollständig</span>}
    </span>
  );
}

type UnitKey = string; // 'g' | 'ml' | 'p0', 'p1', ...

export function FoodDetail({
  food, meal, mode, initialGrams, initialLabel, onDone, onClose, onDelete,
}: {
  food: Food;
  meal: MealId;
  mode: 'diary' | 'recipe' | 'edit';
  initialGrams?: number;
  initialLabel?: string;
  onDone: (r: AmountResult) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const { favorites, toggleFavorite } = useStore();
  const isFav = favorites.some((f) => f.key === food.key);
  const baseUnits: UnitKey[] = food.unit === 'ml' ? ['ml', 'g'] : ['g'];
  const portions = food.portions.slice(0, 6);

  // Initial unit: restore a portion if the saved label says so, else grams.
  const init = useMemo(() => {
    if (initialGrams != null) {
      const m = initialLabel?.match(/^([\d.,]+) × (.+)$/);
      if (m) {
        const i = portions.findIndex((p) => p.label.replace(/^1 /, '') === m[2]);
        if (i >= 0) return { unit: `p${i}`, qty: m[1] };
      }
      const u = initialLabel?.endsWith(' ml') ? 'ml' : 'g';
      return { unit: baseUnits.includes(u) ? u : baseUnits[0], qty: fmt1(initialGrams).replace(/\./g, '') };
    }
    if (food.source === 'recipe' || (food.source === 'off' && portions.length) || (food.source === 'custom' && portions.length)) return { unit: 'p0', qty: '1' };
    return { unit: baseUnits[0], qty: '100' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [unit, setUnit] = useState<UnitKey>(init.unit);
  const [qtyStr, setQtyStr] = useState(init.qty);
  const [m, setMeal] = useState<MealId>(meal);

  const qty = parseNum(qtyStr);
  const portion = unit.startsWith('p') ? portions[Number(unit.slice(1))] : null;
  const grams = Number.isFinite(qty) && qty > 0 ? (portion ? qty * portion.g : qty) : 0;
  const n = scale(food.per100, grams);
  const valid = grams > 0 && grams <= 20000;
  const label = portion ? `${fmt1(qty)} × ${portion.label.replace(/^1 /, '')}` : `${fmt1(qty)} ${unit}`;

  const bump = (d: number) => {
    const cur = Number.isFinite(qty) ? qty : 0;
    const stepv = portion ? 0.5 : cur >= 100 ? 10 : 5;
    const next = Math.max(0, Math.round((cur + d * stepv) * 100) / 100);
    setQtyStr(fmt1(next).replace(/\./g, ''));
  };

  const action = mode === 'edit' || (mode === 'recipe' && initialGrams != null) ? 'Speichern' : mode === 'recipe' ? 'Zum Rezept hinzufügen' : 'Hinzufügen';
  const per = food.unit === 'ml' && food.source !== 'usda' ? '100 ml' : '100 g';

  return (
    <Sheet
      title={food.name}
      onClose={onClose}
      full
      headRight={
        food.source !== 'recipe' && (
          <button className="icon-btn" onClick={() => toggleFavorite(food)} aria-label={isFav ? 'Aus Favoriten entfernen' : 'Zu Favoriten'} aria-pressed={isFav} style={{ color: isFav ? 'var(--c)' : undefined }}>
            <Icon name="star" filled={isFav} />
          </button>
        )
      }
      footer={
        <div className="row">
          {onDelete && (
            <button className="btn danger" onClick={onDelete} aria-label="Eintrag löschen">
              <Icon name="trash" size={20} />
            </button>
          )}
          <button className="btn primary grow" disabled={!valid} onClick={() => onDone({ grams, amountLabel: label, meal: m })}>
            {action} · {fmt0(n.kcal)} kcal
          </button>
        </div>
      }
    >
      <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        {food.sub && <span className="muted small">{food.sub}</span>}
        <SourceBadges food={food} />
      </div>

      <div className="card">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="kcal-big num">
            {fmt0(n.kcal)} <small>kcal</small>
          </div>
          <div className="grow" />
          <div className="muted small num">{valid ? `${fmtG(grams)} ${unit === 'ml' ? 'ml' : 'g'}` : 'Menge eingeben'}</div>
        </div>
        <div className="mbars">
          <MacroRow name="Protein" color="var(--p)" v={n.p} max={Math.max(n.p, n.c, n.f, 1)} />
          <MacroRow name="Kohlenhydrate" color="var(--c)" v={n.c} max={Math.max(n.p, n.c, n.f, 1)} />
          <MacroRow name="Fett" color="var(--f)" v={n.f} max={Math.max(n.p, n.c, n.f, 1)} />
          {n.fib != null && <MacroRow name="Ballaststoffe" color="var(--fib)" v={n.fib} max={Math.max(n.p, n.c, n.f, 1)} />}
        </div>
      </div>

      <h3 className="section-title" style={{ marginTop: 20 }}>Menge</h3>
      <div className="stepper">
        <button className="btn" onClick={() => bump(-1)} aria-label="Weniger"><Icon name="minus" size={20} /></button>
        <div className="input-wrap">
          <input
            id="amount"
            className="input num"
            inputMode="decimal"
            value={qtyStr}
            onChange={(e) => setQtyStr(e.target.value)}
            onFocus={(e) => e.target.select()}
            aria-label="Menge"
          />
        </div>
        <button className="btn" onClick={() => bump(1)} aria-label="Mehr"><Icon name="plus" size={20} /></button>
      </div>
      <div className="chips" style={{ marginTop: 10 }} role="group" aria-label="Einheit">
        {baseUnits.map((u) => (
          <button key={u} className="chip" aria-pressed={unit === u} onClick={() => { if (portion) setQtyStr(String(Math.round(grams))); setUnit(u); }}>
            {u === 'g' ? 'Gramm' : 'Milliliter'}
          </button>
        ))}
        {portions.map((p, i) => (
          <button key={i} className="chip" aria-pressed={unit === `p${i}`} onClick={() => { setUnit(`p${i}`); setQtyStr('1'); }}>
            {p.label.replace(/^1 /, '')} · {fmtG(p.g)} g
          </button>
        ))}
      </div>
      {!portion && (
        <div className="chips" role="group" aria-label="Schnellauswahl">
          {[25, 50, 100, 150, 200, 250, 300, 500].map((g) => (
            <button key={g} className="chip" aria-pressed={qty === g} onClick={() => setQtyStr(String(g))}>{g} {unit}</button>
          ))}
        </div>
      )}
      {unit === 'ml' && food.source === 'usda' && <p className="note">Die USDA-Werte gelten pro 100 g. Für Getränke wird 1 ml ≈ 1 g gerechnet.</p>}
      {!valid && qtyStr !== '' && <p className="note warn">Bitte eine Menge zwischen 0 und 20 000 eingeben.</p>}

      {mode !== 'recipe' && (
        <>
          <h3 className="section-title">Mahlzeit</h3>
          <Segmented label="Mahlzeit" value={m} onChange={setMeal} options={MEALS.map((x) => ({ v: x.id, label: x.name.replace('essen', '') }))} />
        </>
      )}

      <h3 className="section-title">Nährwerte pro {per}</h3>
      <div className="per100">
        <div><b className="num">{fmt0(food.per100.kcal)}</b><span>kcal</span></div>
        <div><b className="num">{fmt1(food.per100.p)}</b><span>Protein g</span></div>
        <div><b className="num">{fmt1(food.per100.c)}</b><span>KH g</span></div>
        <div><b className="num">{fmt1(food.per100.f)}</b><span>Fett g</span></div>
      </div>
      <p className="note" style={{ marginTop: 10 }}>
        Ballaststoffe: {food.per100.fib == null ? 'keine Angabe' : `${fmt1(food.per100.fib)} g`}
        {food.barcode && <> · EAN {food.barcode}</>}
      </p>
      <p className="note">{sourceText(food)}</p>
    </Sheet>
  );
}

function sourceText(f: Food) {
  switch (f.source) {
    case 'usda':
      return 'Quelle: USDA National Nutrient Database, SR Legacy 28 (Laborwerte, gemeinfrei). Deutscher Name übersetzt.';
    case 'off':
      return `Quelle: Open Food Facts (ODbL), Angaben von Herstellern und Community.${f.estimated ? ' Einige Werte fehlen oder wurden aus kJ umgerechnet.' : ''}`;
    case 'recipe':
      return 'Berechnet aus den Zutaten deines Rezepts.';
    default:
      return 'Von dir eingegebene Werte.';
  }
}

function MacroRow({ name, color, v, max }: { name: string; color: string; v: number; max: number }) {
  return (
    <div className="mbar">
      <span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: color }} />{name}</span>
      <div className="progress"><i style={{ width: `${(v / max) * 100}%`, background: color }} /></div>
      <span className="val">{fmt1(v)} g</span>
    </div>
  );
}
