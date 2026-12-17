import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as db from './lib/db';
import { DEFAULT_SETTINGS, type Entry, type Favorite, type Food, type Recipe, type Settings, type WaterLog } from './lib/types';
import { loadFoods, type FoodIndex } from './lib/foods';

interface Toast {
  id: number;
  msg: string;
  action?: { label: string; fn: () => void };
}

interface State {
  ready: boolean;
  entries: Entry[];
  water: WaterLog[];
  custom: Food[];
  recipes: Recipe[];
  favorites: Favorite[];
  settings: Settings;
}

export interface ExportFile {
  app: 'kalo';
  version: 1;
  exportedAt: string;
  entries: Entry[];
  water: WaterLog[];
  custom: Food[];
  recipes: Recipe[];
  favorites: Favorite[];
  settings: Settings;
}

function useStoreValue() {
  const [s, setS] = useState<State>({
    ready: false, entries: [], water: [], custom: [], recipes: [], favorites: [], settings: DEFAULT_SETTINGS,
  });
  const [toast, setToast] = useState<Toast | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const toastTimer = useRef<number>();

  const showToast = useCallback((msg: string, action?: Toast['action']) => {
    window.clearTimeout(toastTimer.current);
    const t = { id: Date.now(), msg, action };
    setToast(t);
    toastTimer.current = window.setTimeout(() => setToast((cur) => (cur?.id === t.id ? null : cur)), action ? 5500 : 2600);
  }, []);

  const fail = useCallback(
    (e: unknown) => {
      console.error(e);
      showToast('Speichern fehlgeschlagen. Ist der Speicher voll oder der private Modus aktiv?');
    },
    [showToast],
  );

  const reload = useCallback(async () => {
    const [entries, water, custom, recipes, favorites, settings] = await Promise.all([
      db.getAll<Entry>('entries'),
      db.getAll<WaterLog>('water'),
      db.getAll<Food>('custom'),
      db.getAll<Recipe>('recipes'),
      db.getAll<Favorite>('favorites'),
      db.getKV<Settings>('settings'),
    ]);
    setS({
      ready: true,
      entries,
      water,
      custom,
      recipes,
      favorites,
      settings: { ...DEFAULT_SETTINGS, ...settings, profile: { ...DEFAULT_SETTINGS.profile, ...settings?.profile } },
    });
  }, []);

  useEffect(() => {
    reload().catch((e) => {
      console.error(e);
      setLoadError('Der Gerätespeicher (IndexedDB) ist nicht verfügbar. Im privaten Modus kann die App keine Daten speichern.');
      setS((x) => ({ ...x, ready: true }));
    });
    db.requestPersistence();
  }, [reload]);

  // ----- entries -----
  const addEntries = useCallback(
    async (list: Entry[]) => {
      setS((x) => ({ ...x, entries: [...x.entries, ...list] }));
      try {
        await db.putMany('entries', list);
      } catch (e) {
        fail(e);
      }
    },
    [fail],
  );

  const updateEntry = useCallback(
    async (e: Entry) => {
      setS((x) => ({ ...x, entries: x.entries.map((o) => (o.id === e.id ? e : o)) }));
      try {
        await db.putMany('entries', [e]);
      } catch (err) {
        fail(err);
      }
    },
    [fail],
  );

  const deleteEntry = useCallback(
    async (e: Entry) => {
      setS((x) => ({ ...x, entries: x.entries.filter((o) => o.id !== e.id) }));
      try {
        await db.remove('entries', e.id);
        showToast(`„${e.food.name}“ gelöscht`, { label: 'Rückgängig', fn: () => addEntries([e]) });
      } catch (err) {
        fail(err);
      }
    },
    [fail, showToast, addEntries],
  );

  // ----- water -----
  const addWater = useCallback(
    async (date: string, ml: number) => {
      const w: WaterLog = { id: db.uid(), date, ml, createdAt: Date.now() };
      setS((x) => ({ ...x, water: [...x.water, w] }));
      try {
        await db.putMany('water', [w]);
      } catch (e) {
        fail(e);
      }
    },
    [fail],
  );

  const deleteWater = useCallback(
    async (w: WaterLog) => {
      setS((x) => ({ ...x, water: x.water.filter((o) => o.id !== w.id) }));
      try {
        await db.remove('water', w.id);
      } catch (e) {
        fail(e);
      }
    },
    [fail],
  );

  // ----- custom foods -----
  const saveCustom = useCallback(
    async (f: Food) => {
      setS((x) => ({ ...x, custom: [...x.custom.filter((o) => o.key !== f.key), f] }));
      try {
        await db.putMany('custom', [f]);
      } catch (e) {
        fail(e);
      }
    },
    [fail],
  );

  const deleteCustom = useCallback(
    async (f: Food) => {
      setS((x) => ({ ...x, custom: x.custom.filter((o) => o.key !== f.key), favorites: x.favorites.filter((o) => o.key !== f.key) }));
      try {
        await db.remove('custom', f.key);
        await db.remove('favorites', f.key);
        showToast(`„${f.name}“ gelöscht`, { label: 'Rückgängig', fn: () => saveCustom(f) });
      } catch (e) {
        fail(e);
      }
    },
    [fail, showToast, saveCustom],
  );

  // ----- recipes -----
  const saveRecipe = useCallback(
    async (r: Recipe) => {
      setS((x) => ({ ...x, recipes: [...x.recipes.filter((o) => o.id !== r.id), r] }));
      try {
        await db.putMany('recipes', [r]);
      } catch (e) {
        fail(e);
      }
    },
    [fail],
  );

  const deleteRecipe = useCallback(
    async (r: Recipe) => {
      setS((x) => ({ ...x, recipes: x.recipes.filter((o) => o.id !== r.id) }));
      try {
        await db.remove('recipes', r.id);
        showToast(`Rezept „${r.name}“ gelöscht`, { label: 'Rückgängig', fn: () => saveRecipe(r) });
      } catch (e) {
        fail(e);
      }
    },
    [fail, showToast, saveRecipe],
  );

  // ----- favourites -----
  const toggleFavorite = useCallback(
    async (food: Food) => {
      const exists = s.favorites.some((f) => f.key === food.key);
      try {
        if (exists) {
          setS((x) => ({ ...x, favorites: x.favorites.filter((f) => f.key !== food.key) }));
          await db.remove('favorites', food.key);
          showToast('Aus Favoriten entfernt');
        } else {
          const fav: Favorite = { key: food.key, food, addedAt: Date.now() };
          setS((x) => ({ ...x, favorites: [...x.favorites, fav] }));
          await db.putMany('favorites', [fav]);
          showToast('Zu Favoriten hinzugefügt');
        }
      } catch (e) {
        fail(e);
      }
    },
    [s.favorites, fail, showToast],
  );

  // ----- settings -----
  const saveSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next: Settings = { ...s.settings, ...patch };
      setS((x) => ({ ...x, settings: next }));
      try {
        await db.setKV('settings', next);
      } catch (e) {
        fail(e);
      }
    },
    [s.settings, fail],
  );

  // ----- export / import / wipe -----
  const exportData = useCallback(
    (): ExportFile => ({
      app: 'kalo',
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: s.entries,
      water: s.water,
      custom: s.custom,
      recipes: s.recipes,
      favorites: s.favorites,
      settings: s.settings,
    }),
    [s],
  );

  const importData = useCallback(
    async (file: ExportFile, replace: boolean) => {
      if (file?.app !== 'kalo' || !Array.isArray(file.entries)) throw new Error('Das ist keine Kalo-Sicherung.');
      const valid = <T,>(arr: unknown, check: (x: any) => boolean): T[] => (Array.isArray(arr) ? (arr.filter(check) as T[]) : []);
      const entries = valid<Entry>(file.entries, (e) => typeof e?.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e?.date) && typeof e?.n?.kcal === 'number' && e?.food);
      const water = valid<WaterLog>(file.water, (w) => typeof w?.id === 'string' && typeof w?.ml === 'number');
      const custom = valid<Food>(file.custom, (f) => typeof f?.key === 'string' && f?.per100);
      const recipes = valid<Recipe>(file.recipes, (r) => typeof r?.id === 'string' && Array.isArray(r?.items));
      const favorites = valid<Favorite>(file.favorites, (f) => typeof f?.key === 'string' && f?.food);
      if (replace) await db.clearAll();
      await db.putMany('entries', entries);
      await db.putMany('water', water);
      await db.putMany('custom', custom);
      await db.putMany('recipes', recipes);
      await db.putMany('favorites', favorites);
      if (file.settings && (replace || !s.settings.onboarded)) await db.setKV('settings', { ...DEFAULT_SETTINGS, ...file.settings });
      else await db.setKV('settings', s.settings);
      await reload();
      return entries.length;
    },
    [reload, s.settings],
  );

  const wipe = useCallback(async () => {
    await db.clearAll();
    await reload();
  }, [reload]);

  // derived: recently used foods (unique by key, newest first)
  const recents = useMemo(() => {
    const seen = new Set<string>();
    const out: Food[] = [];
    const sorted = [...s.entries].sort((a, b) => b.createdAt - a.createdAt);
    for (const e of sorted) {
      if (seen.has(e.food.key)) continue;
      seen.add(e.food.key);
      out.push(e.food);
      if (out.length >= 30) break;
    }
    return out;
  }, [s.entries]);

  // food database (USDA), loaded once in the background
  const [foods, setFoods] = useState<FoodIndex | null>(null);
  const [foodsError, setFoodsError] = useState<string | null>(null);
  useEffect(() => {
    loadFoods()
      .then(setFoods)
      .catch(() => setFoodsError('Die Lebensmitteldatenbank konnte nicht geladen werden. Bitte einmal mit Internet öffnen.'));
  }, []);

  return {
    ...s, loadError, toast, setToast, showToast, recents, foods, foodsError,
    addEntries, updateEntry, deleteEntry, addWater, deleteWater, saveCustom, deleteCustom,
    saveRecipe, deleteRecipe, toggleFavorite, saveSettings, exportData, importData, wipe,
  };
}

export type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const v = useStoreValue();
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider missing');
  return v;
}
