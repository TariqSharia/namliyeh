// What the meal screens work out from an ingredient row: is it missing at home, and how many
// to put on the list. Plain functions so they are tested without a database.
import { addDays, toDay } from './dates';
import type { MealUnit } from './actions';

export type IngredientRow = {
  id: string;
  meal_id: string;
  item_id: string | null;
  free_text: string | null;
  quantity: number | null;
  unit: MealUnit | null;
  excluded: number;
  name_en: string | null;
  name_ar: string | null;
  icon: string | null;
  tracking_mode: 'counted' | 'level' | null;
  stock: number | null;
  current_level: 'full' | 'half' | 'low' | 'out' | null;
};

/**
 * true: not enough at home; false: there is some; null: the app cannot know (typed-in things
 * like spices are not tracked). Amounts in cups or grams cannot be compared with packs at home,
 * so only pieces are compared by number; otherwise "none at home" is what counts as missing.
 */
export function isMissing(r: IngredientRow): boolean | null {
  if (r.excluded) return false;
  if (!r.item_id || !r.tracking_mode) return null;
  const stock = r.stock ?? 0;
  if (r.tracking_mode === 'level') {
    if (r.current_level) return r.current_level === 'low' || r.current_level === 'out';
    return stock <= 0;
  }
  if (r.unit === 'piece' && r.quantity) return stock < r.quantity;
  return stock <= 0;
}

/** How many to put on the shopping list: the pieces still needed, otherwise left for the shopper. */
export function listQuantity(r: IngredientRow): number | null {
  if (r.unit === 'piece' && r.quantity) {
    const need = r.quantity - (r.item_id ? Math.max(0, r.stock ?? 0) : 0);
    return Math.max(1, Math.ceil(need));
  }
  return null;
}

/** The days a month calendar shows: from the Saturday on or before the 1st to the Friday after the last day. */
export function calendarDays(monthFirst: string): string[] {
  const [y, m] = monthFirst.split('-').map(Number) as [number, number];
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  const lead = (first.getDay() + 1) % 7; // Saturday = 0
  const trail = 6 - ((last.getDay() + 1) % 7);
  const start = addDays(toDay(first), -lead);
  const count = lead + last.getDate() + trail;
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** Accepts "3", "1.5", "١٫٥" or "1,5"; anything else (or 0) means no amount. */
export function parseQuantity(text: string): number | null {
  const latin = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,]/g, '.');
  if (!latin) return null;
  const n = Number(latin);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
}
