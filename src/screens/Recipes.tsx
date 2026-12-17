import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Confirm, Sheet } from '../components/ui';
import { useStore } from '../store';
import { uid } from '../lib/db';
import { fmt0, fmtG, parseNum, recipeToFood, recipeTotals, scale } from '../lib/nutrition';
import { todayKey } from '../lib/date';
import type { MealId, Recipe, RecipeItem } from '../lib/types';
import { AddFood, makeEntry } from './AddFood';
import { FoodDetail } from './FoodDetail';

function defaultMeal(): MealId {
  const h = new Date().getHours();
  return h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

export function Recipes() {
  const { recipes, deleteRecipe, saveRecipe, addEntries, showToast } = useStore();
  const [editing, setEditing] = useState<Recipe | null>(null);
  const [logging, setLogging] = useState<Recipe | null>(null);
  const [confirmDel, setConfirmDel] = useState<Recipe | null>(null);
  const [menu, setMenu] = useState<Recipe | null>(null);
  const sorted = [...recipes].sort((a, b) => b.updatedAt - a.updatedAt);

  const blank = (): Recipe => ({ id: uid(), name: '', servings: 2, items: [], cookedWeight: null, createdAt: Date.now(), updatedAt: Date.now() });

  return (
    <div className="screen">
      <div className="title-row">
        <h1 className="large-title">Rezepte</h1>
        <button className="btn primary sm" onClick={() => setEditing(blank())}><Icon name="plus" size={18} /> Neu</button>
      </div>

      {sorted.length === 0 && (
        <div className="card center" style={{ padding: 28 }}>
          <Icon name="book" size={40} />
          <h3 style={{ margin: '10px 0 6px', font: '600 19px var(--display)' }}>Deine Rezepte</h3>
          <p className="muted" style={{ margin: '0 0 16px' }}>Lege Gerichte aus Zutaten an. Kalo berechnet die Nährwerte pro Portion, und du trägst sie mit einem Tipp ein.</p>
          <button className="btn primary" onClick={() => setEditing(blank())}><Icon name="plus" size={20} /> Erstes Rezept erstellen</button>
        </div>
      )}

      {sorted.map((r) => {
        const t = recipeTotals(r);
        return (
          <section key={r.id} className="card" style={{ padding: 16 }}>
            <button className="row" style={{ width: '100%', textAlign: 'left', alignItems: 'flex-start' }} onClick={() => setMenu(r)} aria-label={`${r.name} – Aktionen`}>
              <div className="grow">
                <div style={{ font: '600 18px var(--display)' }}>{r.name}</div>
                <div className="small muted">{r.items.length} Zutaten · {r.servings} {r.servings === 1 ? 'Portion' : 'Portionen'} à {fmt0(t.servingWeight)} g</div>
              </div>
              <div className="v" style={{ textAlign: 'right' }}>
                <b className="num" style={{ font: '700 20px var(--display)' }}>{fmt0(t.perServing.kcal)}</b>
                <div className="small muted">kcal / Portion</div>
              </div>
            </button>
            <div className="small muted num" style={{ marginTop: 8 }}>
              Pro Portion: Protein {fmtG(t.perServing.p)} g · KH {fmtG(t.perServing.c)} g · Fett {fmtG(t.perServing.f)} g
            </div>
            <div className="grid2" style={{ marginTop: 12 }}>
              <button className="btn sm" onClick={() => setEditing(r)}><Icon name="pencil" size={18} /> Bearbeiten</button>
              <button className="btn sm primary" onClick={() => setLogging(r)} disabled={!r.items.length}><Icon name="plus" size={18} /> Eintragen</button>
            </div>
          </section>
        );
      })}

      {menu && (
        <Sheet title={menu.name} onClose={() => setMenu(null)}>
          <div className="list">
            <button className="list-item" onClick={() => { setEditing(menu); setMenu(null); }}><Icon name="pencil" size={20} /> <span className="grow">Bearbeiten</span></button>
            <button className="list-item" onClick={() => { setLogging(menu); setMenu(null); }}><Icon name="plus" size={20} /> <span className="grow">Zu einer Mahlzeit hinzufügen</span></button>
            <button
              className="list-item"
              onClick={() => {
                const copy = { ...menu, id: uid(), name: `${menu.name} (Kopie)`, createdAt: Date.now(), updatedAt: Date.now() };
                saveRecipe(copy);
                setMenu(null);
                showToast('Rezept dupliziert');
              }}
            >
              <Icon name="copy" size={20} /> <span className="grow">Duplizieren</span>
            </button>
            <button className="list-item" style={{ color: 'var(--bad)' }} onClick={() => { setConfirmDel(menu); setMenu(null); }}><Icon name="trash" size={20} /> <span className="grow">Löschen</span></button>
          </div>
        </Sheet>
      )}

      {editing && <RecipeEditor recipe={editing} onClose={() => setEditing(null)} />}

      {logging && (
        <FoodDetail
          food={recipeToFood(logging)}
          meal={defaultMeal()}
          mode="diary"
          onClose={() => setLogging(null)}
          onDone={(r) => {
            const food = recipeToFood(logging);
            addEntries([makeEntry({ food, grams: r.grams, amountLabel: r.amountLabel, estimated: false }, todayKey(), r.meal)]);
            showToast(`${logging.name} eingetragen · ${fmt0(scale(food.per100, r.grams).kcal)} kcal`);
            setLogging(null);
          }}
        />
      )}

      {confirmDel && (
        <Confirm
          title="Rezept löschen?"
          text={`„${confirmDel.name}“ wird gelöscht. Bereits eingetragene Mahlzeiten bleiben im Tagebuch erhalten.`}
          confirmLabel="Löschen"
          danger
          onConfirm={() => deleteRecipe(confirmDel)}
          onClose={() => setConfirmDel(null)}
        />
      )}
    </div>
  );
}

function RecipeEditor({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const { saveRecipe, showToast } = useStore();
  const [name, setName] = useState(recipe.name);
  const [servings, setServings] = useState(String(recipe.servings));
  const [cooked, setCooked] = useState(recipe.cookedWeight ? String(recipe.cookedWeight) : '');
  const [items, setItems] = useState<RecipeItem[]>(recipe.items);
  const [adding, setAdding] = useState<null | 'search' | 'ai'>(null);
  const [editIdx, setEditIdx] = useState<number | null>(null);

  const sv = Math.round(parseNum(servings));
  const cw = cooked.trim() === '' ? null : parseNum(cooked);
  const validServ = Number.isFinite(sv) && sv >= 1 && sv <= 100;
  const validCooked = cw == null || (Number.isFinite(cw) && cw > 0);
  const t = recipeTotals({ items, servings: validServ ? sv : 1, cookedWeight: validCooked ? cw : null });
  const canSave = name.trim() && items.length > 0 && validServ && validCooked;

  const save = async () => {
    await saveRecipe({ ...recipe, name: name.trim(), servings: sv, cookedWeight: cw, items, updatedAt: Date.now() });
    showToast('Rezept gespeichert');
    onClose();
  };

  return (
    <>
      <Sheet
        title={recipe.name ? 'Rezept bearbeiten' : 'Neues Rezept'}
        onClose={onClose}
        full
        footer={<button className="btn primary block" disabled={!canSave} onClick={save}><Icon name="check" size={20} /> Rezept speichern</button>}
      >
        <label className="field">
          <span>Name</span>
          <input id="recipe-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Overnight Oats" />
        </label>
        <div className="grid2">
          <label className="field">
            <span>Portionen</span>
            <div className="stepper" style={{ gridTemplateColumns: '44px minmax(0,1fr) 44px' }}>
              <button className="btn" style={{ padding: 0 }} onClick={() => setServings(String(Math.max(1, (validServ ? sv : 1) - 1)))} aria-label="Weniger Portionen"><Icon name="minus" size={18} /></button>
              <input id="recipe-servings" className="input num" inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} aria-label="Portionen" />
              <button className="btn" style={{ padding: 0 }} onClick={() => setServings(String(Math.min(100, (validServ ? sv : 0) + 1)))} aria-label="Mehr Portionen"><Icon name="plus" size={18} /></button>
            </div>
          </label>
          <label className="field">
            <span>Gewicht fertig (optional)</span>
            <div className="input-wrap">
              <input id="recipe-cooked" className="input num" inputMode="decimal" value={cooked} onChange={(e) => setCooked(e.target.value)} placeholder={fmt0(items.reduce((a, i) => a + i.grams, 0))} />
              <span className="suffix">g</span>
            </div>
          </label>
        </div>
        <p className="note" style={{ marginTop: -4 }}>Beim Kochen verdampft Wasser. Wenn du das fertige Gericht wiegst, stimmen die Werte pro 100 g genauer.</p>
        {!validServ && <p className="note warn">Portionen: 1 bis 100.</p>}

        <div className="card" style={{ marginTop: 6 }}>
          <div className="row">
            <div className="grow">
              <div className="small muted">Pro Portion ({fmt0(t.servingWeight)} g)</div>
              <div className="num" style={{ font: '700 30px var(--display)' }}>{fmt0(t.perServing.kcal)} <span className="small muted">kcal</span></div>
            </div>
            <div className="small muted num" style={{ textAlign: 'right' }}>
              Gesamt {fmt0(t.total.kcal)} kcal<br />{fmt0(t.weight)} g
            </div>
          </div>
          <div className="grid3" style={{ marginTop: 10, textAlign: 'center' }}>
            <div><b className="num">{fmtG(t.perServing.p)} g</b><div className="small muted">Protein</div></div>
            <div><b className="num">{fmtG(t.perServing.c)} g</b><div className="small muted">Kohlenhydrate</div></div>
            <div><b className="num">{fmtG(t.perServing.f)} g</b><div className="small muted">Fett</div></div>
          </div>
        </div>

        <h3 className="section-title">Zutaten <small>{items.length}</small></h3>
        <div className="list">
          {items.length === 0 && <div className="empty">Noch keine Zutaten.</div>}
          {items.map((it, i) => (
            <div key={i} className="list-item">
              <button className="grow" style={{ textAlign: 'left' }} onClick={() => setEditIdx(i)}>
                <div className="t">{it.food.name}</div>
                <div className="s">{it.amountLabel}{!/^[\d.,]+ (g|ml)$/.test(it.amountLabel) ? ` · ${fmtG(it.grams)} ${it.food.unit}` : ''} · {fmt0(scale(it.food.per100, it.grams).kcal)} kcal</div>
              </button>
              <button className="icon-btn plain" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={`${it.food.name} entfernen`}><Icon name="trash" size={20} /></button>
            </div>
          ))}
        </div>
        <div className="grid2" style={{ marginTop: 10 }}>
          <button className="btn" onClick={() => setAdding('search')}><Icon name="search" size={20} /> Zutat suchen</button>
          <button className="btn" onClick={() => setAdding('ai')}><Icon name="sparkle" size={20} /> Als Text</button>
        </div>
      </Sheet>

      {adding && (
        <AddFood
          date={todayKey()}
          meal="lunch"
          mode="recipe"
          startTab={adding === 'ai' ? 'ai' : 'search'}
          onPick={(picked) => setItems((l) => [...l, ...picked.map((p) => ({ food: p.food, grams: p.grams, amountLabel: p.amountLabel }))])}
          onClose={() => setAdding(null)}
        />
      )}

      {editIdx != null && items[editIdx] && (
        <FoodDetail
          food={items[editIdx].food}
          meal="lunch"
          mode="recipe"
          initialGrams={items[editIdx].grams}
          initialLabel={items[editIdx].amountLabel}
          onClose={() => setEditIdx(null)}
          onDelete={() => {
            setItems(items.filter((_, j) => j !== editIdx));
            setEditIdx(null);
          }}
          onDone={(r) => {
            setItems(items.map((x, j) => (j === editIdx ? { ...x, grams: r.grams, amountLabel: r.amountLabel } : x)));
            setEditIdx(null);
          }}
        />
      )}
    </>
  );
}

