// The demo must open in the right language and must never be mistaken for a real home.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from './testDb';

const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/data/db', () => ({
  get db() {
    return state.db;
  }
}));

import { demoLang, isDemoPath } from '../../src/demoMode';
import { seedDemo } from '../../src/demo';

describe('demo address', () => {
  it('is only /demo', () => {
    for (const path of ['/demo', '/demo/']) expect(isDemoPath(path)).toBe(true);
    for (const path of ['/', '/demos', '/privacy', '/x/demo']) expect(isDemoPath(path)).toBe(false);
  });

  it('takes the language from the link, then the browser, and falls back to English', () => {
    expect(demoLang('?lang=ar', 'en-GB')).toBe('ar');
    expect(demoLang('?lang=en', 'ar')).toBe('en');
    expect(demoLang('', 'ar-PS')).toBe('ar');
    expect(demoLang('?lang=fr', 'de-DE')).toBe('en');
    expect(demoLang('', undefined)).toBe('en');
  });
});

describe('sample home', () => {
  let test: ReturnType<typeof createTestDb>;
  let clears: number;

  beforeEach(() => {
    test = createTestDb();
    clears = 0;
    state.db = {
      ...test,
      init: async () => {},
      disconnectAndClear: async () => {
        clears += 1;
        const tables = await test.getAll<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table'`);
        for (const { name } of tables) await test.execute(`DELETE FROM "${name}"`);
      }
    };
  });

  const typed = async () => {
    const rows = [
      ...(await test.getAll<{ name: string }>(`SELECT name FROM households`)),
      ...(await test.getAll<{ name: string }>(`SELECT name FROM meals`)),
      ...(await test.getAll<{ name: string }>(`SELECT name FROM money_categories`)),
      ...(await test.getAll<{ name: string }>(`SELECT name FROM locations`)),
      ...(await test.getAll<{ name: string }>(`SELECT name FROM labels`))
    ];
    return rows.map((r) => r.name).join(' ');
  };

  it('has no Arabic in the English home, and no English in the Arabic one', async () => {
    await seedDemo('en');
    expect(await typed()).not.toMatch(/[\u0600-\u06FF]/);
    await seedDemo('ar');
    expect(await typed()).not.toMatch(/[A-Za-z]/);
  });

  it('keeps what the visitor did today, and starts fresh in another language', async () => {
    await seedDemo('en');
    await test.execute(`UPDATE households SET name = 'Changed'`);
    await seedDemo('en');
    expect(clears).toBe(1);
    expect(await typed()).toContain('Changed');
    await seedDemo('ar');
    expect(clears).toBe(2);
    expect(await test.getAll(`SELECT id FROM households`)).toHaveLength(1);
  });

  it('starts fresh on another day, so nothing in it looks out of date', async () => {
    await seedDemo('en');
    await test.execute(`UPDATE households SET created_at = '2020-01-01T10:00:00.000Z'`);
    await seedDemo('en');
    expect(clears).toBe(2);
  });
});
