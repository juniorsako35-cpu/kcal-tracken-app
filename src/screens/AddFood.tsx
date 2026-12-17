import { useState } from 'react';
import { Sheet, Segmented } from '../components/ui';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { uid } from '../lib/db';
import { scale, fmt0 } from '../lib/nutrition';
import { offByBarcode } from '../lib/off';
import { MEALS, type Entry, type Food, type MealId } from '../lib/types';
import { FoodSearch } from './FoodSearch';
import { FoodDetail } from './FoodDetail';
import { Scanner } from './Scanner';
import { Assistant } from './Assistant';
import { ManualFood } from './ManualFood';

type Tab = 'search' | 'scan' | 'ai' | 'manual';

export interface Picked {
  food: Food;
  grams: number;
  amountLabel: string;
  estimated: boolean;
}

export function makeEntry(p: Picked, date: string, meal: MealId): Entry {
  return {
    id: uid(),
    date,
    meal,
    food: p.food,
    grams: p.grams,
    amountLabel: p.amountLabel,
    n: scale(p.food.per100, p.grams),
    estimated: p.estimated || !!p.food.estimated,
    createdAt: Date.now(),
  };
}

/**
 * The "add food" hub. In diary mode it logs entries to `date`/`meal`;
 * in recipe mode it hands the picked items to `onPick` instead.
 */
export function AddFood({ date, meal: meal0, mode = 'diary', onPick, onClose, startTab = 'search' }: { date: string; meal: MealId; mode?: 'diary' | 'recipe'; onPick?: (items: Picked[]) => void; onClose: () => void; startTab?: Tab }) {
  const { addEntries, custom, showToast } = useStore();
  const [tab, setTab] = useState<Tab>(startTab);
  const [meal, setMeal] = useState<MealId>(meal0);
  const [detail, setDetail] = useState<Food | null>(null);
  const [added, setAdded] = useState(0);
  const [scan, setScan] = useState<{ code: string; state: 'loading' | 'notfound' | 'nonutri' | 'error'; msg?: string } | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [newFromBarcode, setNewFromBarcode] = useState<string | null>(null);

  const commit = (items: Picked[], m: MealId = meal) => {
    if (mode === 'recipe') {
      onPick?.(items);
      onClose();
      return;
    }
    addEntries(items.map((p) => makeEntry(p, date, m)));
    setAdded((a) => a + items.length);
    const kcal = items.reduce((a, p) => a + scale(p.food.per100, p.grams).kcal, 0);
    const mealName = MEALS.find((x) => x.id === m)!.name;
    showToast(items.length === 1 ? `${items[0].food.name} · ${fmt0(kcal)} kcal → ${mealName}` : `${items.length} Einträge · ${fmt0(kcal)} kcal → ${mealName}`);
  };

  const onCode = async (code: string) => {
    const own = custom.find((f) => f.barcode === code);
    if (own) {
      setDetail(own);
      return;
    }
    setScan({ code, state: 'loading' });
    try {
      const r = await offByBarcode(code);
      if (r.kind === 'ok') {
        setScan(null);
        setDetail(r.food);
      } else if (r.kind === 'not-found') setScan({ code, state: 'notfound' });
      else setScan({ code, state: 'nonutri', msg: r.name });
    } catch {
      setScan({ code, state: 'error', msg: navigator.onLine ? 'Open Food Facts ist gerade nicht erreichbar.' : 'Du bist offline. Für neue Produkte wird Internet benötigt.' });
    }
  };

  const rescan = () => {
    setScan(null);
    setScanKey((k) => k + 1);
  };

  const title = mode === 'recipe' ? 'Zutat hinzufügen' : `Zu ${MEALS.find((x) => x.id === meal)!.name}`;

  return (
    <>
      <Sheet
        title={title}
        onClose={onClose}
        full
        headRight={added > 0 ? <span className="badge ok"><Icon name="check" size={14} /> {added}</span> : undefined}
      >
        <div style={{ position: 'sticky', top: -4, zIndex: 2, background: 'var(--bg)', paddingBottom: 10, paddingTop: 4 }}>
          <Segmented
            label="Art der Eingabe"
            value={tab}
            onChange={(t) => { setTab(t); setScan(null); }}
            options={[
              { v: 'search', label: 'Suche' },
              { v: 'scan', label: 'Scanner' },
              { v: 'ai', label: 'Assistent' },
              { v: 'manual', label: 'Manuell' },
            ]}
          />
          {mode === 'diary' && tab !== 'search' && (
            <div className="chips" style={{ marginTop: 8 }} role="group" aria-label="Mahlzeit">
              {MEALS.map((x) => (
                <button key={x.id} className="chip" aria-pressed={meal === x.id} onClick={() => setMeal(x.id)}>{x.name}</button>
              ))}
            </div>
          )}
        </div>

        {tab === 'search' && <FoodSearch onSelect={setDetail} allowRecipes={mode === 'diary'} />}

        {tab === 'scan' && (
          <>
            {!scan && <Scanner key={scanKey} onCode={onCode} />}
            {scan?.state === 'loading' && <div className="card center">Suche Produkt {scan.code} …</div>}
            {scan && scan.state !== 'loading' && (
              <div className="card">
                <div style={{ fontWeight: 600, marginBottom: 6 }}>
                  {scan.state === 'notfound' && `Produkt ${scan.code} ist nicht in Open Food Facts.`}
                  {scan.state === 'nonutri' && `„${scan.msg}“ hat in Open Food Facts keine Nährwerte.`}
                  {scan.state === 'error' && scan.msg}
                </div>
                <p className="note">Du kannst die Werte von der Verpackung abschreiben. Das Produkt wird mit dem Barcode gespeichert und beim nächsten Scan sofort erkannt.</p>
                <div className="grid2">
                  <button className="btn" onClick={rescan}>Erneut scannen</button>
                  {scan.state !== 'error' ? (
                    <button className="btn primary" onClick={() => setNewFromBarcode(scan.code)}>Selbst anlegen</button>
                  ) : (
                    <button className="btn primary" onClick={() => onCode(scan.code)}>Nochmal versuchen</button>
                  )}
                </div>
              </div>
            )}
            <p className="note" style={{ marginTop: 10 }}>Produktdaten von Open Food Facts (ODbL). Gescannte Produkte, die du einträgst, sind danach auch offline unter „Zuletzt“ verfügbar.</p>
          </>
        )}

        {tab === 'ai' && (
          <Assistant
            confirmLabel={mode === 'recipe' ? 'Zum Rezept hinzufügen' : 'Alle eintragen'}
            onConfirm={(items) => commit(items)}
          />
        )}

        {tab === 'manual' && (
          <ManualFood
            quickAllowed={mode === 'diary'}
            onSaved={(f, addNow) => {
              if (addNow) setDetail(f);
              else showToast(`„${f.name}“ gespeichert`);
            }}
            onQuick={(f) => commit([{ food: f, grams: 100, amountLabel: '1 Portion', estimated: false }])}
          />
        )}
      </Sheet>

      {detail && (
        <FoodDetail
          food={detail}
          meal={meal}
          mode={mode}
          onClose={() => {
            setDetail(null);
            if (tab === 'scan') rescan();
          }}
          onDone={(r) => {
            commit([{ food: detail, grams: r.grams, amountLabel: r.amountLabel, estimated: false }], r.meal);
            setDetail(null);
            if (tab === 'scan') rescan();
          }}
        />
      )}

      {newFromBarcode && (
        <Sheet title="Produkt anlegen" onClose={() => setNewFromBarcode(null)} full>
          <ManualFood
            barcode={newFromBarcode}
            onSaved={(f, addNow) => {
              setNewFromBarcode(null);
              setScan(null);
              if (addNow) setDetail(f);
              else {
                showToast(`„${f.name}“ gespeichert`);
                rescan();
              }
            }}
          />
        </Sheet>
      )}
    </>
  );
}
