import { useState } from 'react';
import { Segmented } from '../components/ui';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { uid } from '../lib/db';
import { fmt0, fmt1, parseNum } from '../lib/nutrition';
import type { Food } from '../lib/types';
import { validBarcode } from '../lib/off';

const toStr = (v: number | null | undefined) => (v == null ? '' : fmt1(v).replace(/\./g, ''));

/** Create or edit an own food (values per 100 g/ml), or log a one-off quick entry. */
export function ManualFood({
  initial, barcode, onSaved, onQuick, quickAllowed = true, canAddNow = true,
}: {
  initial?: Food;
  barcode?: string;
  onSaved: (f: Food, addNow: boolean) => void;
  onQuick?: (f: Food) => void;
  quickAllowed?: boolean;
  canAddNow?: boolean;
}) {
  const { saveCustom } = useStore();
  const [mode, setMode] = useState<'food' | 'quick'>(initial || barcode || !quickAllowed ? 'food' : 'quick');
  const [name, setName] = useState(initial?.name ?? '');
  const [brand, setBrand] = useState(initial?.sub && initial.sub !== 'Eigenes Lebensmittel' ? initial.sub : '');
  const [unit, setUnit] = useState<'g' | 'ml'>(initial?.unit ?? 'g');
  const [kcal, setKcal] = useState(toStr(initial?.per100.kcal));
  const [p, setP] = useState(toStr(initial?.per100.p));
  const [c, setC] = useState(toStr(initial?.per100.c));
  const [f, setF] = useState(toStr(initial?.per100.f));
  const [fib, setFib] = useState(toStr(initial?.per100.fib));
  const [pName, setPName] = useState(initial?.portions[0]?.label.replace(/^1 /, '') ?? '');
  const [pSize, setPSize] = useState(toStr(initial?.portions[0]?.g));
  const [ean, setEan] = useState(initial?.barcode ?? barcode ?? '');

  const v = {
    kcal: parseNum(kcal), p: p === '' ? 0 : parseNum(p), c: c === '' ? 0 : parseNum(c), f: f === '' ? 0 : parseNum(f),
    fib: fib === '' ? null : parseNum(fib), ps: pSize === '' ? null : parseNum(pSize),
  };
  const errors: string[] = [];
  if (!name.trim()) errors.push('Name fehlt.');
  if (!Number.isFinite(v.kcal) || v.kcal < 0) errors.push('Kalorien fehlen.');
  if ([v.p, v.c, v.f].some((x) => !Number.isFinite(x) || x < 0) || (v.fib != null && (!Number.isFinite(v.fib) || v.fib < 0))) errors.push('Ungültige Nährwerte.');
  if (mode === 'food') {
    if (v.kcal > 950) errors.push('Mehr als 950 kcal pro 100 g ist nicht möglich (reines Fett hat etwa 900).');
    if (v.p + v.c + v.f > 100.5) errors.push('Protein + Kohlenhydrate + Fett können zusammen nicht über 100 g pro 100 g liegen.');
    if (v.ps != null && (!Number.isFinite(v.ps) || v.ps <= 0)) errors.push('Portionsgröße ungültig.');
    if (ean && !validBarcode(ean)) errors.push('Barcode-Prüfziffer passt nicht.');
  }
  const calc = 4 * v.p + 4 * v.c + 9 * v.f;
  const mismatch = Number.isFinite(v.kcal) && v.kcal > 0 && calc > 0 && Math.abs(calc - v.kcal) > Math.max(30, v.kcal * 0.2);

  const build = (): Food => {
    if (mode === 'quick') {
      // A one-off entry: stored as "1 Portion = 100 g" so the given values are exactly the entry's totals.
      return {
        key: `custom:${uid()}`, source: 'custom', name: name.trim(), sub: 'Schnelleintrag',
        per100: { kcal: v.kcal, p: v.p, c: v.c, f: v.f, fib: v.fib }, unit: 'g', portions: [{ label: '1 Portion', g: 100 }],
      };
    }
    const portions = v.ps ? [{ label: `1 ${pName.trim() || 'Portion'}`, g: v.ps }] : [];
    return {
      key: initial?.key ?? `custom:${uid()}`, source: 'custom', name: name.trim(), sub: brand.trim() || 'Eigenes Lebensmittel',
      per100: { kcal: v.kcal, p: v.p, c: v.c, f: v.f, fib: v.fib }, unit, portions, barcode: ean ? ean.replace(/\D/g, '') : undefined,
    };
  };

  const numField = (id: string, label: string, val: string, set: (s: string) => void, suffix: string) => (
    <label className="field">
      <span>{label}</span>
      <div className="input-wrap">
        <input id={id} className="input num" inputMode="decimal" value={val} onChange={(e) => set(e.target.value)} />
        <span className="suffix">{suffix}</span>
      </div>
    </label>
  );

  return (
    <div>
      {!initial && !barcode && quickAllowed && (
        <div style={{ marginBottom: 14 }}>
          <Segmented label="Art" value={mode} onChange={setMode} options={[{ v: 'quick', label: 'Schnelleintrag' }, { v: 'food', label: 'Eigenes Lebensmittel' }]} />
        </div>
      )}
      <p className="note" style={{ marginTop: 0 }}>
        {mode === 'quick'
          ? 'Für einmalige Einträge, z. B. ein Gericht im Restaurant: Gib die Werte für die ganze Portion ein.'
          : 'Werte von der Nährwerttabelle der Verpackung übernehmen (pro 100 g bzw. 100 ml). Das Lebensmittel wird gespeichert und ist offline wiederverwendbar.'}
      </p>
      <label className="field">
        <span>Name</span>
        <input id="mf-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={mode === 'quick' ? 'z. B. Pizza Margherita (Restaurant)' : 'z. B. Proteinriegel Schoko'} />
      </label>
      {mode === 'food' && (
        <div className="grid2">
          <label className="field">
            <span>Marke (optional)</span>
            <input id="mf-brand" className="input" value={brand} onChange={(e) => setBrand(e.target.value)} />
          </label>
          <label className="field">
            <span>Angaben pro</span>
            <select id="mf-unit" className="select" value={unit} onChange={(e) => setUnit(e.target.value as 'g' | 'ml')}>
              <option value="g">100 g</option>
              <option value="ml">100 ml</option>
            </select>
          </label>
        </div>
      )}
      <div className="grid2">
        {numField('mf-kcal', mode === 'quick' ? 'Kalorien (gesamt)' : `Kalorien pro 100 ${unit}`, kcal, setKcal, 'kcal')}
        {numField('mf-p', 'Protein', p, setP, 'g')}
        {numField('mf-c', 'Kohlenhydrate', c, setC, 'g')}
        {numField('mf-f', 'Fett', f, setF, 'g')}
        {numField('mf-fib', 'Ballaststoffe (optional)', fib, setFib, 'g')}
      </div>
      {mode === 'food' && (
        <>
          <div className="grid2">
            <label className="field">
              <span>Portion (optional)</span>
              <input id="mf-pname" className="input" value={pName} onChange={(e) => setPName(e.target.value)} placeholder="z. B. Riegel" />
            </label>
            {numField('mf-psize', 'Portionsgröße', pSize, setPSize, unit)}
          </div>
          <label className="field">
            <span>Barcode (optional)</span>
            <input id="mf-ean" className="input num" inputMode="numeric" value={ean} onChange={(e) => setEan(e.target.value)} />
          </label>
        </>
      )}
      {mismatch && (
        <p className="note warn">
          Hinweis: Aus den Makros ergeben sich etwa {fmt0(calc)} kcal. Bitte die Angaben prüfen (Alkohol oder Zuckeralkohole können Abweichungen erklären).
        </p>
      )}
      {errors.length > 0 && (name || kcal) && <p className="note warn">{errors.join(' ')}</p>}

      {mode === 'quick' ? (
        <button className="btn primary block" disabled={errors.length > 0} onClick={() => onQuick?.(build())}>
          <Icon name="plus" size={20} /> Eintragen · {Number.isFinite(v.kcal) ? fmt0(v.kcal) : 0} kcal
        </button>
      ) : (
        <div className={canAddNow ? 'grid2' : ''}>
          <button className={`btn${canAddNow ? '' : ' primary block'}`} disabled={errors.length > 0} onClick={async () => { const food = build(); await saveCustom(food); onSaved(food, false); }}>
            Speichern
          </button>
          {canAddNow && (
            <button className="btn primary" disabled={errors.length > 0} onClick={async () => { const food = build(); await saveCustom(food); onSaved(food, true); }}>
              Speichern &amp; eintragen
            </button>
          )}
        </div>
      )}
    </div>
  );
}
