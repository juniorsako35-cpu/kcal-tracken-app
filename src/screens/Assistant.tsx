import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/ui';
import { useStore } from '../store';
import { parseMeal, type ParsedItem } from '../lib/parser';
import { fmt0, fmt1, fmtG, parseNum, scale, sum } from '../lib/nutrition';
import type { Food } from '../lib/types';
import { FoodSearch } from './FoodSearch';

const EXAMPLES = [
  'Ich habe 200 g Hähnchenbrust, 150 g Reis und etwas Gemüse gegessen.',
  '2 Eier, 2 Scheiben Vollkornbrot mit Butter und ein Kaffee',
  '250 g Naturjoghurt mit Heidelbeeren und 1 EL Honig',
  'Spaghetti Bolognese und 0,5 l Cola',
];

/** Text → foods. Shows every item for review before anything is saved. */
export function Assistant({ confirmLabel, onConfirm }: { confirmLabel: string; onConfirm: (items: { food: Food; grams: number; amountLabel: string; estimated: boolean }[]) => void }) {
  const { foods, foodsError } = useStore();
  const [text, setText] = useState('');
  const [items, setItems] = useState<ParsedItem[] | null>(null);
  const [changing, setChanging] = useState<string | null>(null);

  const analyse = () => {
    if (!foods || !text.trim()) return;
    setItems(parseMeal(text, foods));
  };

  const update = (id: string, patch: Partial<ParsedItem>) => setItems((list) => list?.map((i) => (i.id === id ? { ...i, ...patch } : i)) ?? null);
  const ready = (items ?? []).filter((i) => i.food && i.grams > 0);
  const total = sum(ready.map((i) => scale(i.food!.per100, i.grams)));

  return (
    <div>
      <div className="callout info" style={{ marginBottom: 12 }}>
        Beschreibe deine Mahlzeit in eigenen Worten. Der Assistent sucht die Lebensmittel in der Datenbank und rechnet mit deren Nährwerten.
        Er läuft auf deinem Gerät, ohne Cloud-KI und ohne Kosten. Geschätzte Mengen werden markiert. Vor dem Speichern prüfst du alles.
      </div>
      <label className="field">
        <span>Was hast du gegessen oder getrunken?</span>
        <textarea
          id="assistant-text"
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="z. B. 200 g Hähnchenbrust, 150 g Reis und etwas Gemüse"
        />
      </label>
      {!items && (
        <div className="chips" aria-label="Beispiele">
          {EXAMPLES.map((ex) => (
            <button key={ex} className="chip" onClick={() => setText(ex)} style={{ fontWeight: 500 }}>
              {ex.length > 34 ? ex.slice(0, 32) + ' …' : ex}
            </button>
          ))}
        </div>
      )}
      {foodsError && <div className="callout">{foodsError}</div>}
      <button className="btn primary block" onClick={analyse} disabled={!foods || !text.trim()} style={{ marginTop: 8 }}>
        <Icon name="sparkle" size={20} /> {foods ? 'Analysieren' : 'Datenbank lädt …'}
      </button>

      {items && (
        <>
          <h3 className="section-title">
            Erkannt <small>{items.length} {items.length === 1 ? 'Eintrag' : 'Einträge'}</small>
          </h3>
          {items.length === 0 && <div className="card muted">Nichts erkannt. Nenne Lebensmittel, am besten mit Menge, z. B. „150 g Reis“.</div>}
          {items.map((it) => {
            const n = it.food ? scale(it.food.per100, it.grams) : null;
            return (
              <div className="card" key={it.id} style={{ padding: 14, marginBottom: 10 }}>
                <div className="small muted" style={{ marginBottom: 4 }}>„{it.text}“</div>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <button className="grow" style={{ textAlign: 'left' }} onClick={() => setChanging(it.id)} aria-label="Lebensmittel ändern">
                    <div style={{ fontWeight: 600 }}>{it.food ? it.food.name : 'Nicht gefunden – tippen zum Suchen'}</div>
                    <div className="small" style={{ color: 'var(--kcal)', fontWeight: 600 }}>ändern</div>
                  </button>
                  <button className="icon-btn plain" onClick={() => setItems((l) => l!.filter((x) => x.id !== it.id))} aria-label="Entfernen">
                    <Icon name="trash" size={20} />
                  </button>
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <div className="input-wrap" style={{ width: 120 }}>
                    <input
                      className="input num"
                      inputMode="decimal"
                      value={fmt1(it.grams).replace(/\./g, '')}
                      onChange={(e) => {
                        const g = parseNum(e.target.value);
                        update(it.id, { grams: Number.isFinite(g) ? g : 0, amountLabel: `${e.target.value} g`, estimated: false, reasons: it.reasons.filter((r) => !/Menge|Standardportion|Portionsgröße|angenommen/.test(r)) });
                      }}
                      aria-label="Menge in Gramm"
                    />
                    <span className="suffix">g</span>
                  </div>
                  <div className="grow" />
                  {n && (
                    <div className="v" style={{ textAlign: 'right' }}>
                      <b className="num">{fmt0(n.kcal)} kcal</b>
                      <div className="small muted num">P {fmtG(n.p)} · KH {fmtG(n.c)} · F {fmtG(n.f)}</div>
                    </div>
                  )}
                </div>
                {(it.estimated || it.reasons.length > 0) && (
                  <div style={{ marginTop: 8, display: 'grid', gap: 4 }}>
                    {it.estimated && <span className="badge est" style={{ justifySelf: 'start' }}>Schätzung – bitte prüfen</span>}
                    {it.reasons.map((r) => (
                      <span key={r} className="note">{r}</span>
                    ))}
                  </div>
                )}
                {it.alternatives.length > 0 && (
                  <div className="chips" style={{ marginTop: 8 }} aria-label="Alternativen">
                    {it.alternatives.slice(0, 4).map((a) => (
                      <button key={a.key} className="chip" style={{ fontWeight: 500 }} onClick={() => update(it.id, { food: a, alternatives: [it.food!, ...it.alternatives.filter((x) => x.key !== a.key)].filter(Boolean) })}>
                        {a.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {ready.length > 0 && (
            <div className="card row" style={{ marginBottom: 10 }}>
              <div className="grow">
                <div className="small muted">Summe</div>
                <div style={{ font: '700 24px var(--display)' }} className="num">{fmt0(total.kcal)} kcal</div>
              </div>
              <div className="small muted num" style={{ textAlign: 'right' }}>
                Protein {fmtG(total.p)} g<br />KH {fmtG(total.c)} g · Fett {fmtG(total.f)} g
              </div>
            </div>
          )}
          <button
            className="btn primary block"
            disabled={!ready.length}
            onClick={() => {
              onConfirm(ready.map((i) => ({ food: i.food!, grams: i.grams, amountLabel: i.amountLabel, estimated: i.estimated || !!i.food!.estimated })));
              setItems(null);
              setText('');
            }}
          >
            <Icon name="check" size={20} /> {confirmLabel} ({ready.length})
          </button>
        </>
      )}

      {changing && (
        <Sheet title="Lebensmittel wählen" onClose={() => setChanging(null)} full>
          <FoodSearch
            autoFocus
            allowRecipes={false}
            onSelect={(f) => {
              update(changing, { food: f, reasons: (items?.find((i) => i.id === changing)?.reasons ?? []).filter((r) => !/Kein passendes/.test(r)) });
              setChanging(null);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
