import { describe, expect, it } from 'vitest';
import { calendarDays, isMissing, listQuantity, parseQuantity, type IngredientRow } from '../../src/data/meals';

const row = (r: Partial<IngredientRow>): IngredientRow => ({
  id: 'x',
  meal_id: 'm',
  item_id: 'i',
  free_text: null,
  quantity: null,
  unit: null,
  excluded: 0,
  name_en: null,
  name_ar: null,
  icon: null,
  tracking_mode: 'counted',
  stock: 0,
  current_level: null,
  ...r
});

describe('meal ingredients', () => {
  it('counts pieces against what is at home', () => {
    expect(isMissing(row({ unit: 'piece', quantity: 3, stock: 1 }))).toBe(true);
    expect(isMissing(row({ unit: 'piece', quantity: 3, stock: 3 }))).toBe(false);
    expect(listQuantity(row({ unit: 'piece', quantity: 3, stock: 1 }))).toBe(2);
  });
  it('treats cups and grams as missing only when none is at home', () => {
    expect(isMissing(row({ unit: 'cup', quantity: 3, stock: 1 }))).toBe(false);
    expect(isMissing(row({ unit: 'cup', quantity: 3, stock: 0 }))).toBe(true);
    expect(listQuantity(row({ unit: 'cup', quantity: 3 }))).toBeNull();
  });
  it('reads level items by their level', () => {
    expect(isMissing(row({ tracking_mode: 'level', current_level: 'low', stock: 1 }))).toBe(true);
    expect(isMissing(row({ tracking_mode: 'level', current_level: 'half' }))).toBe(false);
  });
  it('does not know typed-in things, and never counts skipped ones', () => {
    expect(isMissing(row({ item_id: null, free_text: 'بهارات', tracking_mode: null }))).toBeNull();
    expect(isMissing(row({ excluded: 1, stock: 0 }))).toBe(false);
  });
});

describe('calendar', () => {
  it('starts on Saturday and ends on Friday', () => {
    const days = calendarDays('2026-12-01'); // 1 Dec 2026 is a Tuesday
    expect(days[0]).toBe('2026-11-28');
    expect(days.at(-1)).toBe('2027-01-01');
    expect(days.length % 7).toBe(0);
  });
});

describe('typed amounts', () => {
  it('accepts Arabic digits and decimal commas', () => {
    expect(parseQuantity('١٫٥')).toBe(1.5);
    expect(parseQuantity('2,5')).toBe(2.5);
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });
});
