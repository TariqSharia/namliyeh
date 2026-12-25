// The meal plan with the real actions and SQL: plan maqluba, give it ingredients, make it again
// months later and find them filled in, then move and swap days.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb, type TestDb } from './testDb';

let tdb: TestDb;
vi.mock('../../src/data/db', () => ({
  get db() {
    return tdb;
  }
}));

const actions = await import('../../src/data/actions');
const q = await import('../../src/data/queries');
const { isMissing } = await import('../../src/data/meals');

const HH = 'hh-1';
const ctx = { householdId: HH, userId: 'user-tariq', mainCurrency: 'ILS' as const, moneyEnabled: false };

beforeEach(() => {
  tdb = createTestDb();
  tdb.insert('households', { id: HH, name: 'بيتنا', main_currency: 'ILS', money_enabled: 0, share_prices: 1 });
  tdb.insert('categories', { id: 'c-veg', icon: '🥕', name_en: 'Vegetables', expiry_type: 'none', status: 'approved', sort_order: 1 });
  tdb.insert('items', { id: 'eggplant', category_id: 'c-veg', name_ar: 'باذنجان', name_en: 'Eggplant', tracking_mode: 'counted', status: 'approved' });
});

const ingredients = (mealId: string) => tdb.getAll<{ id: string; item_id: string | null; quantity: number | null } & Record<string, unknown>>(q.MEAL_INGREDIENTS, [HH, mealId]);
const planned = (from: string, to: string) => tdb.getAll<{ id: string; day: string; meal_id: string; name: string }>(q.PLANNED_MEALS, [HH, from, to]);

describe('meal plan', () => {
  it('keeps one ingredient list per dish, filled in the next time', async () => {
    const first = await actions.planMeal(ctx, '2026-12-22', { name: 'مقلوبة' });
    const [{ meal_id }] = await planned('2026-12-22', '2026-12-23');
    await actions.addMealIngredient(ctx, meal_id!, { itemId: 'eggplant', quantity: 3, unit: 'piece' });
    await actions.addMealIngredient(ctx, meal_id!, { freeText: 'بهارات مقلوبة' });

    // Months later: the same dish, its ingredients already there; a change overwrites the one list.
    const again = await actions.planMeal(ctx, '2027-03-05', { mealId: meal_id! });
    expect(again).not.toBe(first);
    const rows = await ingredients(meal_id!);
    expect(rows).toHaveLength(2);
    await actions.updateMealIngredient(ctx, rows[0]!.id, { quantity: 4 });
    expect((await ingredients(meal_id!))[0]!.quantity).toBe(4);
    expect(await tdb.getAll(`SELECT * FROM meal_ingredients`)).toHaveLength(2);

    // Nothing at home yet: eggplant is missing, the typed-in spice is unknown, a skipped one is not counted.
    const [eggplant, spice] = (await ingredients(meal_id!)) as never[];
    expect(isMissing(eggplant)).toBe(true);
    expect(isMissing(spice)).toBeNull();
    await actions.updateMealIngredient(ctx, (eggplant as { id: string }).id, { excluded: 1 });
    expect(isMissing((await ingredients(meal_id!))[0] as never)).toBe(false);
  });

  it('moves and swaps days, and undo puts them back', async () => {
    const a = await actions.planMeal(ctx, '2026-12-22', { name: 'مقلوبة' });
    await actions.planMeal(ctx, '2026-12-23', { name: 'منسف' });
    const moves = await actions.swapPlannedMeal(ctx, a, '2026-12-23');
    let rows = await planned('2026-12-01', '2027-01-01');
    expect(rows.map((r) => `${r.day} ${r.name}`)).toEqual(['2026-12-22 منسف', '2026-12-23 مقلوبة']);

    await actions.restorePlannedDays(ctx, moves);
    rows = await planned('2026-12-01', '2027-01-01');
    expect(rows.map((r) => `${r.day} ${r.name}`)).toEqual(['2026-12-22 مقلوبة', '2026-12-23 منسف']);

    // Eaten three days: it shows on each of them, including across the month's end.
    await actions.setPlannedMealDays(ctx, a, 3);
    expect((await planned('2026-12-24', '2026-12-25')).map((r) => r.name)).toEqual(['مقلوبة']);
    expect((await planned('2026-12-25', '2026-12-26')).map((r) => r.name)).toEqual([]);
    await actions.setPlannedMealDays(ctx, a, 1);

    // Copy: the same dish on another day, sharing its one ingredient list.
    const copy = await actions.copyPlannedMeal(ctx, a, '2026-12-27');
    const both = await planned('2026-12-22', '2026-12-28');
    expect(both.filter((r) => r.name === 'مقلوبة').map((r) => r.day)).toEqual(['2026-12-22', '2026-12-27']);
    expect(new Set(both.filter((r) => r.name === 'مقلوبة').map((r) => r.meal_id)).size).toBe(1);
    await actions.setPlannedMealDeleted(ctx, copy!, true);

    await actions.movePlannedMeal(ctx, a, '2026-12-30');
    await actions.setPlannedMealDeleted(ctx, a, true);
    rows = await planned('2026-12-01', '2027-01-01');
    expect(rows.map((r) => r.name)).toEqual(['منسف']);
  });

  it('renames, joins a dish entered twice, and deletes, all with undo', async () => {
    const a = await actions.planMeal(ctx, '2026-12-22', { name: 'مقلوبة' });
    await actions.planMeal(ctx, '2026-12-22', { name: 'مقلوبه غلط' });
    await actions.planMeal(ctx, '2026-12-22', { name: 'منسف' });
    const day = await planned('2026-12-22', '2026-12-23');
    const good = day.find((r) => r.id === a)!.meal_id;
    const wrong = day.find((r) => r.name === 'مقلوبه غلط')!.meal_id;
    const later = await actions.planMeal(ctx, '2026-12-30', { mealId: wrong });
    await actions.addMealIngredient(ctx, wrong, { itemId: 'eggplant', quantity: 3, unit: 'piece' });
    const names = async () => (await planned('2026-12-01', '2027-01-01')).map((r) => `${r.day.slice(8)} ${r.name}`).sort();
    const before = await names();

    await actions.renameMeal(ctx, good, ' مقلوبة دجاج ');
    expect(await names()).toContain('22 مقلوبة دجاج');
    await actions.renameMeal(ctx, good, 'مقلوبة');

    // Joined: one on the 22nd, the later day follows, and the ingredients come along.
    const joined = await actions.joinMeals(ctx, wrong, good);
    expect(await names()).toEqual(['22 مقلوبة', '22 منسف', '30 مقلوبة']);
    expect(await ingredients(good)).toHaveLength(1);
    await actions.restoreMeal(ctx, joined);
    expect(await names()).toEqual(before);
    expect(await ingredients(good)).toHaveLength(0);
    expect(await ingredients(wrong)).toHaveLength(1);

    // An entry taken off earlier stays off when the delete is undone.
    await actions.setPlannedMealDeleted(ctx, later, true);
    const kept = await names();
    const undo = await actions.deleteMeal(ctx, wrong);
    expect(await names()).toEqual(['22 مقلوبة', '22 منسف']);
    expect((await tdb.getAll<{ id: string }>(q.MY_MEALS, [HH])).map((m) => m.id)).not.toContain(wrong);
    await actions.restoreMeal(ctx, undo);
    expect(await names()).toEqual(kept);
  });
});
