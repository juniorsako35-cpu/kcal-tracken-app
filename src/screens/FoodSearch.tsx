import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { searchIndex, searchList } from '../lib/foods';
import { offSearch } from '../lib/off';
import { recipeToFood, fmt0 } from '../lib/nutrition';
import type { Food } from '../lib/types';
import { SOURCE_LABEL } from './FoodDetail';

type Filter = 'recent' | 'fav' | 'custom' | 'recipes';

export function FoodRow({ food, onClick, right }: { food: Food; onClick: () => void; right?: React.ReactNode }) {
  const portion = food.portions[0];
  return (
    <button className="list-item" onClick={onClick}>
      <div className="grow">
        <div className="t">{food.name}</div>
        <div className="s">
          {food.sub ? `${food.sub} · ` : ''}
          {SOURCE_LABEL[food.source]}
          {food.estimated ? ' · Schätzung' : ''}
        </div>
      </div>
      {right ?? (
        <div className="v">
          <b>{fmt0(food.per100.kcal)} kcal</b>
          <span className="small muted">{food.source === 'recipe' && portion ? `pro Portion ${fmt0((food.per100.kcal * portion.g) / 100)}` : `pro 100 ${food.unit === 'ml' && food.source !== 'usda' ? 'ml' : 'g'}`}</span>
        </div>
      )}
    </button>
  );
}

/** Search across own foods, recipes, the USDA database and (on request) Open Food Facts. */
export function FoodSearch({ onSelect, autoFocus, allowRecipes = true }: { onSelect: (f: Food) => void; autoFocus?: boolean; allowRecipes?: boolean }) {
  const { foods, foodsError, recents, favorites, custom, recipes } = useStore();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('recent');
  const [off, setOff] = useState<{ q: string; state: 'idle' | 'loading' | 'done' | 'error'; items: Food[]; err?: string }>({ q: '', state: 'idle', items: [] });
  const abort = useRef<AbortController>();
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const offl = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', offl);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', offl);
      abort.current?.abort();
    };
  }, []);

  const recipeFoods = useMemo(() => (allowRecipes ? recipes.map(recipeToFood) : []), [recipes, allowRecipes]);
  const mine = useMemo(() => {
    const all = [...recipeFoods, ...custom, ...favorites.map((f) => f.food)];
    const seen = new Set<string>();
    return all.filter((f) => (seen.has(f.key) ? false : (seen.add(f.key), true)));
  }, [recipeFoods, custom, favorites]);

  const query = q.trim();
  const mineHits = useMemo(() => (query ? searchList(mine, query).slice(0, 8) : []), [mine, query]);
  const local = useMemo(() => {
    if (!foods || !query) return [];
    const keys = new Set(mineHits.map((f) => f.key));
    return searchIndex(foods, query, 40).map((s) => s.food).filter((f) => !keys.has(f.key));
  }, [foods, query, mineHits]);

  const runOff = async () => {
    if (!query) return;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setOff({ q: query, state: 'loading', items: [] });
    try {
      const items = await offSearch(query, ac.signal);
      setOff({ q: query, state: 'done', items });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setOff({ q: query, state: 'error', items: [], err: (e as Error).message || 'Suche fehlgeschlagen' });
    }
  };

  // No German-named hit in the local database (e.g. "Laugenbrezel", a brand, a foreign product):
  // search Open Food Facts automatically after a short typing pause (once per query, rate-limit friendly).
  const hasGoodLocal = mineHits.length > 0 || local.some((f) => !f.sub?.includes('englische Bezeichnung'));
  useEffect(() => {
    if (!foods || !online || query.length < 3 || hasGoodLocal || off.q === query) return;
    const t = window.setTimeout(runOff, 900);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, hasGoodLocal, online, foods]);

  const listFor = (f: Filter): Food[] =>
    f === 'recent' ? recents : f === 'fav' ? favorites.map((x) => x.food) : f === 'custom' ? custom : recipeFoods;

  const emptyText: Record<Filter, string> = {
    recent: 'Noch nichts eingetragen. Suche oben nach einem Lebensmittel.',
    fav: 'Noch keine Favoriten. Tippe in der Detailansicht auf den Stern.',
    custom: 'Noch keine eigenen Lebensmittel. Lege sie unter „Manuell“ an.',
    recipes: 'Noch keine Rezepte. Erstelle sie im Tab „Rezepte“.',
  };

  return (
    <div>
      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          (document.activeElement as HTMLElement)?.blur();
          if (online) runOff();
        }}
      >
        <Icon name="search" />
        <input
          id="food-search"
          type="search"
          placeholder="Lebensmittel oder Produkt suchen"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus={autoFocus}
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Lebensmittel suchen"
        />
        {q && (
          <button type="button" className="icon-btn plain" onClick={() => setQ('')} aria-label="Suche leeren" style={{ width: 32, height: 32 }}>
            <Icon name="close" size={18} />
          </button>
        )}
      </form>

      {!query && (
        <>
          <div className="chips" style={{ marginTop: 12 }} role="group" aria-label="Liste">
            {(
              [
                ['recent', 'Zuletzt', 'clock'],
                ['fav', 'Favoriten', 'star'],
                ['custom', 'Eigene', 'pencil'],
                ...(allowRecipes ? [['recipes', 'Rezepte', 'book']] : []),
              ] as [Filter, string, string][]
            ).map(([k, label, ic]) => (
              <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                <Icon name={ic} size={16} /> {label}
              </button>
            ))}
          </div>
          <div className="list" style={{ marginTop: 6 }}>
            {listFor(filter).length ? (
              listFor(filter).map((f) => <FoodRow key={f.key} food={f} onClick={() => onSelect(f)} />)
            ) : (
              <div className="empty">{emptyText[filter]}</div>
            )}
          </div>
        </>
      )}

      {query && (
        <>
          {mineHits.length > 0 && (
            <>
              <h3 className="section-title">Meine Lebensmittel</h3>
              <div className="list">{mineHits.map((f) => <FoodRow key={f.key} food={f} onClick={() => onSelect(f)} />)}</div>
            </>
          )}

          {hasGoodLocal ? (
            <>
          <h3 className="section-title">
            Lebensmittel <small>{foods ? `${local.length}${local.length === 40 ? '+' : ''} Treffer` : ''}</small>
          </h3>
          {foodsError && <div className="callout">{foodsError}</div>}
          {!foods && !foodsError && <div className="empty">Datenbank wird geladen …</div>}
          {foods && (
            <div className="list">
              {local.length ? local.map((f) => <FoodRow key={f.key} food={f} onClick={() => onSelect(f)} />) : <div className="empty">Keine Treffer in der Grunddatenbank.</div>}
            </div>
          )}

          <h3 className="section-title">
            Produkte weltweit <small>Open Food Facts</small>
          </h3>
          {off.state === 'done' && off.q === query ? (
            <div className="list">
              {off.items.length ? (
                off.items.map((f) => <FoodRow key={f.key} food={f} onClick={() => onSelect(f)} />)
              ) : (
                <div className="empty">Keine Produkte mit Nährwerten gefunden.</div>
              )}
            </div>
          ) : off.state === 'loading' ? (
            <div className="card center muted">Suche in Open Food Facts …</div>
          ) : (
            <button className="btn block" onClick={runOff} disabled={!online}>
              <Icon name="globe" size={20} /> {online ? `Online nach „${query}“ suchen` : 'Offline – Online-Suche nicht möglich'}
            </button>
          )}
          {off.state === 'error' && <p className="note warn">{off.err}</p>}
            </>
          ) : (
            <>
          <h3 className="section-title">
            Produkte weltweit <small>Open Food Facts</small>
          </h3>
          {off.state === 'done' && off.q === query ? (
            <div className="list">
              {off.items.length ? (
                off.items.map((f) => <FoodRow key={f.key} food={f} onClick={() => onSelect(f)} />)
              ) : (
                <div className="empty">Keine Produkte mit Nährwerten gefunden.</div>
              )}
            </div>
          ) : off.state === 'loading' ? (
            <div className="card center muted">Suche in Open Food Facts …</div>
          ) : (
            <button className="btn block" onClick={runOff} disabled={!online}>
              <Icon name="globe" size={20} /> {online ? `Online nach „${query}“ suchen` : 'Offline – Online-Suche nicht möglich'}
            </button>
          )}
          {off.state === 'error' && <p className="note warn">{off.err}</p>}
          <h3 className="section-title">
            Lebensmittel <small>{foods ? `${local.length}${local.length === 40 ? '+' : ''} Treffer` : ''}</small>
          </h3>
          {foodsError && <div className="callout">{foodsError}</div>}
          {!foods && !foodsError && <div className="empty">Datenbank wird geladen …</div>}
          {foods && (
            <div className="list">
              {local.length ? local.map((f) => <FoodRow key={f.key} food={f} onClick={() => onSelect(f)} />) : <div className="empty">Keine Treffer in der Grunddatenbank.</div>}
            </div>
          )}

            </>
          )}
          <p className="note" style={{ marginTop: 8 }}>Produkte aus allen Ländern: Open Food Facts (ODbL). Grunddatenbank: USDA SR Legacy.</p>
        </>
      )}
    </div>
  );
}
