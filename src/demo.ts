// The sample home that the demo shows (see demoMode.ts). Stored on this device only.
import { recordPurchase, setLevel, addToList, takeFromStock, planMeal, addMealIngredient, setPlannedMealDays } from './data/actions';
import { addDays, today } from './data/dates';
import { db } from './data/db';
import type { Lang } from './i18n';

export const DEMO_USER = '00000000-0000-4000-8000-000000000001';
const HH = '00000000-0000-4000-8000-0000000000aa';

const CATS: [string, string | null, string, string, string, string | null, number | null, string][] = [
  ['c-food', null, '🍽️', 'Food', 'طعام', 'printed', null, 'pantry'],
  ['c-grains', 'c-food', '🌾', 'Rice and grains', 'أرز وحبوب', null, null, 'pantry'],
  ['c-dairy', 'c-food', '🥛', 'Dairy and eggs', 'ألبان وبيض', 'printed', null, 'fridge'],
  ['c-fruit', 'c-food', '🍎', 'Fruit', 'فواكه', 'estimated', 7, 'fridge'],
  ['c-veg', 'c-food', '🥕', 'Vegetables', 'خضار', 'estimated', 7, 'fridge'],
  ['c-bakery', 'c-food', '🍞', 'Bread', 'خبز', 'estimated', 3, 'pantry'],
  ['c-clean', null, '🧽', 'Cleaning', 'تنظيف', 'none', null, 'laundry'],
  ['c-care', null, '🧼', 'Personal care', 'عناية شخصية', 'none', null, 'bathroom'],
  ['c-paper', null, '🧻', 'Paper and bags', 'ورق وأكياس', 'none', null, 'other']
];

const ITEMS: [string, string, string, string, string, 'counted' | 'level', number | null][] = [
  ['i-rice', 'c-grains', '🍚', 'Long-grain rice', 'أرز طويل الحبة', 'level', null],
  ['i-rice2', 'c-grains', '🍚', 'Short-grain rice', 'أرز قصير الحبة', 'level', null],
  ['i-sugar', 'c-grains', '🧂', 'Sugar', 'سكر', 'level', null],
  ['i-milk', 'c-dairy', '🥛', 'Milk', 'حليب', 'counted', null],
  ['i-eggs', 'c-dairy', '🥚', 'Eggs', 'بيض', 'counted', null],
  ['i-labneh', 'c-dairy', '🥣', 'Labneh', 'لبنة', 'counted', null],
  ['i-banana', 'c-fruit', '🍌', 'Bananas', 'موز', 'counted', 5],
  ['i-apple', 'c-fruit', '🍎', 'Apples', 'تفاح', 'counted', 14],
  ['i-tomato', 'c-veg', '🍅', 'Tomatoes', 'بندورة', 'counted', 7],
  ['i-cucumber', 'c-veg', '🥒', 'Cucumbers', 'خيار', 'counted', 7],
  ['i-bread', 'c-bakery', '🫓', 'Arabic bread', 'خبز عربي', 'counted', 3],
  ['i-dish', 'c-clean', '🧽', 'Dish soap', 'سائل جلي', 'level', null],
  ['i-laundry', 'c-clean', '🧺', 'Laundry detergent', 'مسحوق غسيل', 'level', null],
  ['i-soap', 'c-care', '🧼', 'Soap', 'صابون', 'counted', null],
  ['i-shampoo', 'c-care', '🧴', 'Shampoo', 'شامبو', 'level', null],
  ['i-tp', 'c-paper', '🧻', 'Toilet paper', 'ورق حمّام', 'counted', null]
];

/** Fills the sample home. One left from an earlier day, or in the other language, starts fresh. */
export async function seedDemo(lang: Lang): Promise<void> {
  await db.init();
  const existing = await db.getOptional<{ language: Lang; day: string }>(
    `SELECT p.language, substr(h.created_at, 1, 10) AS day FROM households h, profiles p WHERE h.id = ? AND p.id = ?`,
    [HH, DEMO_USER]
  );
  const now = new Date().toISOString();
  if (existing?.language === lang && existing.day === now.slice(0, 10)) return;
  await db.disconnectAndClear();
  const say = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  await db.writeTransaction(async (tx) => {
    await tx.execute(`INSERT INTO profiles (id, display_name, language) VALUES (?, ?, ?)`, [DEMO_USER, say('Tariq', 'طارق'), lang]);
    await tx.execute(
      `INSERT INTO households (id, name, main_currency, money_enabled, share_prices, created_at) VALUES (?, ?, 'ILS', 1, 1, ?)`,
      [HH, say('Our home', 'بيتنا'), now]
    );
    await tx.execute(
      `INSERT INTO household_members (id, household_id, user_id, display_name, role, joined_at) VALUES (?, ?, ?, ?, 'owner', ?)`,
      [crypto.randomUUID(), HH, DEMO_USER, say('Tariq', 'طارق'), now]
    );
    for (const [type, name] of [
      ['fridge', say('Fridge', 'الثلاجة')],
      ['pantry', say('Pantry', 'المؤونة')],
      ['bathroom', say('Bathroom', 'الحمّام')],
      ['laundry', say('Laundry', 'الغسيل')]
    ]) {
      await tx.execute(`INSERT INTO locations (id, household_id, name, type) VALUES (?, ?, ?, ?)`, [crypto.randomUUID(), HH, name, type]);
    }
    await tx.execute(`INSERT INTO labels (id, household_id, name, color, is_default) VALUES (?, ?, ?, 'olive', 1)`, [crypto.randomUUID(), HH, say('Essential', 'أساسي')]);
    await tx.execute(`INSERT INTO labels (id, household_id, name, color, is_default) VALUES (?, ?, ?, 'saffron', 1)`, [crypto.randomUUID(), HH, say('Extra', 'إضافي')]);
    const moneyCats: [string, string, string, string, number][] = [
      ['mc-salary', 'income', say('Salary', 'راتب'), '💼', 10],
      ['mc-home', 'expense', say('Household shopping', 'مشتريات البيت'), '🛒', 10],
      ['mc-bills', 'expense', say('Electricity and water', 'كهرباء وماء'), '💡', 30],
      ['mc-transport', 'expense', say('Transport and fuel', 'مواصلات ووقود'), '⛽', 40]
    ];
    for (const [id, type, name, icon, sort] of moneyCats) {
      await tx.execute(`INSERT INTO money_categories (id, household_id, type, name, icon, sort_order) VALUES (?, ?, ?, ?, ?, ?)`, [
        id,
        HH,
        type,
        name,
        icon,
        sort
      ]);
    }
    for (const [id, parent, icon, en, ar, expiry, shelf, loc] of CATS) {
      await tx.execute(
        `INSERT INTO categories (id, parent_id, icon, name_en, name_ar, expiry_type, shelf_life_days, default_location_type, sort_order, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`,
        [id, parent, icon, en, ar, expiry, shelf, loc, CATS.findIndex((c) => c[0] === id)]
      );
    }
    for (const [id, cat, icon, en, ar, mode, shelf] of ITEMS) {
      await tx.execute(
        `INSERT INTO items (id, category_id, icon, name_en, name_ar, tracking_mode, shelf_life_days, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved')`,
        [id, cat, icon, en, ar, mode, shelf]
      );
    }
  });

  const ctx = { householdId: HH, userId: DEMO_USER, mainCurrency: 'ILS' as const, moneyEnabled: true };
  await recordPurchase(ctx, {
    storeId: null,
    currency: 'ILS',
    rateToMain: 1,
    total: null,
    moneyCategoryId: 'mc-home',
    lines: [
      { itemId: 'i-rice', quantity: 1, unitPrice: 3200 },
      { itemId: 'i-milk', quantity: 2, unitPrice: 650, printedExpiry: addDays(today(), 1) },
      { itemId: 'i-labneh', quantity: 1, unitPrice: 1400, printedExpiry: addDays(today(), 3) },
      { itemId: 'i-banana', quantity: 6, unitPrice: 150 },
      { itemId: 'i-tomato', quantity: 2, unitPrice: 400 },
      { itemId: 'i-bread', quantity: 2, unitPrice: 500 },
      { itemId: 'i-dish', quantity: 1, unitPrice: 1200 },
      { itemId: 'i-soap', quantity: 3, unitPrice: 300 },
      { itemId: 'i-tp', quantity: 1, unitPrice: 2500 },
      { itemId: 'i-eggs', quantity: 1, unitPrice: 1800 }
    ]
  });
  await takeFromStock(ctx, 'i-eggs', 1);
  await setLevel(ctx, 'i-dish', 'low');
  await addToList(ctx, { freeText: say('Batteries', 'بطاريات') });
  // A few planned meals around today, one with ingredients.
  const names = {
    mujaddara: say('Mujaddara', 'مجدرة'),
    mulukhiyah: say('Mulukhiyah', 'ملوخية'),
    maqluba: say('Maqluba', 'مقلوبة'),
    mansaf: say('Mansaf', 'منسف'),
    lentil: say('Lentil soup', 'شوربة عدس'),
    musakhan: say('Musakhan', 'مسخن'),
    mahshi: say('Mahshi', 'محشي')
  };
  const plan: [number, keyof typeof names][] = [
    [-3, 'mujaddara'],
    [-1, 'mulukhiyah'],
    [0, 'maqluba'],
    [1, 'mansaf'],
    [3, 'lentil'],
    [4, 'musakhan'],
    [7, 'mahshi'],
    [9, 'maqluba']
  ];
  let maqluba = '';
  for (const [offset, meal] of plan) {
    const id = await planMeal(ctx, addDays(today(), offset), maqluba && meal === 'maqluba' ? { mealId: maqluba } : { name: names[meal] });
    if (meal === 'mansaf') await setPlannedMealDays(ctx, id, 2);
    if (meal === 'maqluba' && !maqluba) maqluba = (await db.get<{ meal_id: string }>(`SELECT meal_id FROM meal_plan_entries WHERE id = ?`, [id])).meal_id;
  }
  await addMealIngredient(ctx, maqluba, { itemId: 'i-rice2', quantity: 3, unit: 'cup' });
  await addMealIngredient(ctx, maqluba, { itemId: 'i-tomato', quantity: 3, unit: 'piece' });
  await addMealIngredient(ctx, maqluba, { itemId: 'i-labneh', quantity: 1, unit: 'kg' });
  await addMealIngredient(ctx, maqluba, { freeText: say('Chicken', 'دجاج'), quantity: 1, unit: 'piece' });
  await addMealIngredient(ctx, maqluba, { freeText: say('Maqluba spices', 'بهارات مقلوبة'), quantity: 2, unit: 'spoon' });
  await db.execute(
    `INSERT INTO transactions (id, household_id, type, amount, currency, rate_to_main, amount_main, date, money_category_id, user_id, created_at)
     VALUES (?, ?, 'income', 650000, 'ILS', 1, 650000, ?, 'mc-salary', ?, ?)`,
    [crypto.randomUUID(), HH, today(), DEMO_USER, now]
  );
}
