export type MealId = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const MEALS: { id: MealId; name: string }[] = [
  { id: 'breakfast', name: 'Frühstück' },
  { id: 'lunch', name: 'Mittagessen' },
  { id: 'dinner', name: 'Abendessen' },
  { id: 'snack', name: 'Snacks' },
];

/** Nutrients. kcal in kcal, the rest in grams. fib is null when the source has no value. */
export interface Nutrients {
  kcal: number;
  p: number;
  c: number;
  f: number;
  fib: number | null;
}

export type FoodSource = 'usda' | 'off' | 'custom' | 'recipe';

export interface Portion {
  label: string;
  g: number;
}

/** A food as the app shows and logs it. Values are per 100 g (or 100 ml). */
export interface Food {
  key: string; // e.g. "usda:05062", "off:4000417025005", "custom:abc", "recipe:xyz"
  source: FoodSource;
  name: string;
  sub?: string; // brand or category
  per100: Nutrients;
  unit: 'g' | 'ml';
  portions: Portion[];
  /** true when values are not from a lab-analysed source (user-entered or converted). */
  estimated?: boolean;
  barcode?: string;
}

export interface Entry {
  id: string;
  date: string; // YYYY-MM-DD local
  meal: MealId;
  food: Food; // snapshot, so the diary keeps working offline and if the source changes
  grams: number; // amount in g (or ml)
  amountLabel: string; // how the user entered it, e.g. "250 g" or "2 × mittel"
  n: Nutrients; // totals for this entry
  estimated: boolean; // amount or values are an estimate
  note?: string;
  createdAt: number;
}

export interface WaterLog {
  id: string;
  date: string;
  ml: number;
  createdAt: number;
}

export interface RecipeItem {
  food: Food;
  grams: number;
  amountLabel: string;
}

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  items: RecipeItem[];
  /** Weight of the finished dish if known (e.g. after cooking). Otherwise the sum of ingredients. */
  cookedWeight?: number | null;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Favorite {
  key: string;
  food: Food;
  addedAt: number;
}

export type Sex = 'female' | 'male';
export type GoalKind = 'lose' | 'maintain' | 'gain';

export interface Profile {
  sex: Sex | null;
  age: number | null;
  height: number | null; // cm
  weight: number | null; // kg
  activity: number; // PAL factor
  goal: GoalKind;
}

export interface Settings {
  profile: Profile;
  kcalGoal: number;
  macroPct: { p: number; c: number; f: number };
  waterGoal: number;
  theme: 'system' | 'light' | 'dark';
  onboarded: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  profile: { sex: null, age: null, height: null, weight: null, activity: 1.375, goal: 'maintain' },
  kcalGoal: 2000, // EU reference intake for an average adult (Regulation (EU) No 1169/2011, Annex XIII)
  macroPct: { p: 20, c: 50, f: 30 },
  waterGoal: 2000,
  theme: 'system',
  onboarded: false,
};
