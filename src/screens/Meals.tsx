import { useQuery } from '@powersync/react';
import { useMemo, useState } from 'react';
import { useHousehold } from '../app/household';
import { go, href, replace } from '../app/router';
import { planMeal, setPlannedMealDeleted, type MealChoice } from '../data/actions';
import { addDays, monthStart, today } from '../data/dates';
import { calendarDays } from '../data/meals';
import { MY_MEALS, PLANNED_MEALS } from '../data/queries';
import { dateFmt, numberFmt, useLang, useT } from '../i18n';
import { EditMeal, type MyMeal } from '../ui/EditMeal';
import { Icon } from '../ui/Icon';
import { Screen } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { matches, normalize } from '../ui/search';
import { useToast } from '../ui/Toast';

export type PlannedMeal = {
  id: string;
  day: string;
  days: number;
  meal_id: string;
  name: string;
  added_by: string | null;
  added_by_name: string | null;
  ingredient_count: number;
};

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * The family's meal calendar. Anyone at home fills a day; tapping a day shows its meals under
 * the calendar, and tapping a meal opens its ingredients. Months ahead are one tap away.
 */
export function Meals({ day }: { day?: string }) {
  const t = useT();
  const lang = useLang();
  const { ctx } = useHousehold();
  const now = today();
  const selected = day ?? now;
  const month = monthStart(selected);
  const days = useMemo(() => calendarDays(month), [month]);
  const { data: planned } = useQuery<PlannedMeal>(PLANNED_MEALS, [ctx.householdId, days[0]!, addDays(days.at(-1)!, 1)]);
  const [adding, setAdding] = useState(false);
  const toast = useToast();

  const byDay = useMemo(() => {
    // A meal eaten over several days shows on each of them; `nth` says which day it is (1 = cooked).
    const map = new Map<string, (PlannedMeal & { nth: number })[]>();
    for (const p of planned) {
      for (let n = 0; n < Math.max(1, p.days); n++) {
        const d = addDays(p.day, n);
        map.set(d, [...(map.get(d) ?? []), { ...p, nth: n + 1 }]);
      }
    }
    // On each day, what is cooked that day comes before leftovers.
    for (const list of map.values()) list.sort((a, b) => (a.nth === 1 ? 0 : 1) - (b.nth === 1 ? 0 : 1));
    return map;
  }, [planned]);

  const weekdays = t('weekdays').split(' ');
  const sep = lang === 'ar' ? '، ' : ', ';
  const selectedMeals = byDay.get(selected) ?? [];
  const dayTitle = selected === now ? t('todayDay', { day: dateFmt(selected, lang, { weekday: 'long', day: 'numeric' }) }) : dateFmt(selected, lang, { weekday: 'long', day: 'numeric', month: 'long' });

  // Going to the current month lands on today; any other month on its first day.
  const openMonth = (m: string) => replace({ name: 'meals', day: m === monthStart(now) ? now : m });

  return (
    <Screen title={t('meals')} showBack={false}>
      <div className="month-switch">
        <button className="icon-btn" onClick={() => openMonth(shiftMonth(month, -1))} aria-label={t('previousMonth')}>
          <Icon name="back" />
        </button>
        <span className="month-name">{dateFmt(month, lang, { month: 'long', year: 'numeric' })}</span>
        <button className="icon-btn" onClick={() => openMonth(shiftMonth(month, 1))} aria-label={t('nextMonth')}>
          <Icon name="forward" />
        </button>
      </div>

      <div className="cal card">
        <div className="cal-head" aria-hidden="true">
          {weekdays.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="cal-grid">
          {days.map((d) => {
            const meals = byDay.get(d) ?? [];
            const outside = d.slice(0, 7) !== month.slice(0, 7);
            const cls = ['cal-day', d === now && 'today', d < now && 'past', outside && 'outside', d === selected && 'on', meals.length > 0 && 'has'].filter(Boolean).join(' ');
            const label = [dateFmt(d, lang, { weekday: 'long', day: 'numeric', month: 'long' }), ...meals.map((m) => m.name)].join(sep);
            return (
              <button key={d} className={cls} onClick={() => replace({ name: 'meals', day: d })} aria-label={label} aria-pressed={d === selected}>
                <span className="cal-num">{numberFmt(Number(d.slice(8)), lang)}</span>
                {meals[0] && <span className={`cal-meal${meals[0].nth > 1 ? ' cont' : ''}`}>{meals[0].name}</span>}
                {meals.length > 1 && <span className="cal-more">+{numberFmt(meals.length - 1, lang)}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <section className="card day-card" aria-live="polite">
        <h2 className="day-title">{dayTitle}</h2>
        {selectedMeals.length === 0 && <p className="hint">{t('noMealThisDay')}</p>}
        {selectedMeals.map((m) => (
          <div key={m.id} className="day-meal">
            <a className="day-meal-link" href={href({ name: 'meal', id: m.id })}>
              <span className="row-text">
                <span className="day-meal-name">{m.name}</span>
                <span className="row-sub">
                  {[
                    m.days > 1 ? t('dayNofM', { n: numberFmt(m.nth, lang), m: numberFmt(m.days, lang) }) : null,
                    m.nth === 1 && m.ingredient_count > 0 ? t('ingredientsN', { n: numberFmt(m.ingredient_count, lang) }) : null,
                    m.added_by_name ? t('addedByName', { name: m.added_by_name }) : null
                  ]
                    .filter(Boolean)
                    .join(sep)}
                </span>
              </span>
              <Icon name="forward" size={20} />
            </a>
            <button
              className="icon-btn quiet"
              aria-label={t('removeName', { name: m.name })}
              onClick={async () => {
                await setPlannedMealDeleted(ctx, m.id, true);
                toast(t('mealRemoved'), () => setPlannedMealDeleted(ctx, m.id, false));
              }}
            >
              <Icon name="close" size={20} />
            </button>
          </div>
        ))}
        <button className="btn ghost wide" onClick={() => setAdding(true)}>
          <Icon name="plus" size={20} /> {selectedMeals.length ? t('anotherMeal') : t('addMeal')}
        </button>
      </section>

      {adding && (
        <MealChooser
          title={t('whichMeal')}
          onClose={() => setAdding(false)}
          onChoose={async (choice) => {
            // Already cooked on this day: open it instead of entering it twice.
            const already = 'mealId' in choice ? selectedMeals.find((m) => m.nth === 1 && m.meal_id === choice.mealId) : undefined;
            const id = already?.id ?? (await planMeal(ctx, selected, choice));
            setAdding(false);
            go({ name: 'meal', id });
          }}
        />
      )}
    </Screen>
  );
}

/**
 * Type a meal's name: dishes this home made before come up first, with their ingredients ready.
 * A new name makes a new dish. The same name is never made twice, so each dish keeps one list.
 */
export function MealChooser({ title, onClose, onChoose }: { title: string; onClose: () => void; onChoose: (choice: MealChoice) => void | Promise<void> }) {
  const t = useT();
  const lang = useLang();
  const { ctx } = useHousehold();
  const { data: mine } = useQuery<MyMeal>(MY_MEALS, [ctx.householdId]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<MyMeal | null>(null);

  const typed = text.trim();
  const shown = typed ? mine.filter((m) => matches(typed, m.name)) : mine;
  const same = typed ? mine.find((m) => normalize(m.name) === normalize(typed)) : undefined;

  async function choose(choice: MealChoice) {
    if (busy) return;
    setBusy(true);
    try {
      await onChoose(choice);
    } finally {
      setBusy(false);
    }
  }

  // Fixing a dish takes the panel's place, then comes back to the list.
  if (editing) return <EditMeal key={editing.id} mealId={editing.id} name={editing.name} onClose={() => setEditing(null)} onChanged={onClose} />;

  return (
    <Sheet key="choose" title={title} onClose={onClose}>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!typed) return;
          void choose(same ? { mealId: same.id } : { name: typed });
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('mealNameHint')} aria-label={t('mealNameHint')} maxLength={80} enterKeyHint="done" />
        <button className="btn primary" disabled={!typed || busy}>
          {t('add')}
        </button>
      </form>

      {typed && !same && (
        <button className="btn ghost wide" onClick={() => void choose({ name: typed })} disabled={busy}>
          <Icon name="plus" size={20} /> {t('newMealName', { name: typed })}
        </button>
      )}

      {shown.length > 0 && (
        <>
          {!typed && <h3 className="section-title">{t('mealsBefore')}</h3>}
          <ul className="rows">
            {shown.slice(0, 30).map((m) => (
              <li key={m.id} className="row">
                <button className="row-main" onClick={() => void choose({ mealId: m.id })} disabled={busy}>
                  <span className="row-text">
                    <span className="row-title">{m.name}</span>
                    {m.ingredient_count > 0 && <span className="row-sub">{t('ingredientsN', { n: numberFmt(m.ingredient_count, lang) })}</span>}
                  </span>
                </button>
                <button className="icon-btn quiet" aria-label={t('editMealNamed', { name: m.name })} onClick={() => setEditing(m)} disabled={busy}>
                  <Icon name="pencil" size={20} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
