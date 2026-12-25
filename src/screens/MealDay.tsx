import { useQuery } from '@powersync/react';
import { useEffect, useState } from 'react';
import { useHousehold } from '../app/household';
import { go, replace } from '../app/router';
import {
  addMealIngredient,
  addToList,
  changePlannedMeal,
  copyPlannedMeal,
  MEAL_UNITS,
  movePlannedMeal,
  removeFromList,
  restorePlannedDays,
  setMealIngredientDeleted,
  setPlannedMealDays,
  setPlannedMealDeleted,
  swapPlannedMeal,
  updateMealIngredient,
  type MealUnit
} from '../data/actions';
import { addDays } from '../data/dates';
import { isMissing, listQuantity, parseQuantity, type IngredientRow } from '../data/meals';
import { MEAL_INGREDIENTS, NEED_TO_BUY, PLANNED_MEAL } from '../data/queries';
import { dateFmt, nameOf, numberFmt, useLang, useT } from '../i18n';
import { EditMeal } from '../ui/EditMeal';
import { Icon } from '../ui/Icon';
import { ItemArt } from '../ui/ItemArt';
import { ItemPicker } from '../ui/ItemPicker';
import { Empty, Screen } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { Stepper } from '../ui/Stepper';
import { normalize } from '../ui/search';
import { useToast } from '../ui/Toast';
import { MealChooser } from './Meals';

type Planned = { id: string; day: string; days: number; meal_id: string; name: string };
type NeedLine = { item_id: string | null; free_text: string | null };

/**
 * One day's meal: its ingredients, each with what is at home and a button to put it on the
 * shopping list. Ingredients belong to the dish, so what is entered here fills in next time.
 */
export function MealDay({ id }: { id: string }) {
  const t = useT();
  const lang = useLang();
  const toast = useToast();
  const { ctx } = useHousehold();
  const { data: entries, isLoading } = useQuery<Planned>(PLANNED_MEAL, [ctx.householdId, id]);
  const entry = entries[0];
  const { data: rows } = useQuery<IngredientRow>(MEAL_INGREDIENTS, [ctx.householdId, entry?.meal_id ?? '']);
  const { data: need } = useQuery<NeedLine>(NEED_TO_BUY, [ctx.householdId]);
  const [sheet, setSheet] = useState<null | 'change' | 'move' | 'swap' | 'copy' | 'edit' | 'ingredient'>(null);

  if (!entry) {
    return (
      <Screen title={t('meals')}>
        {!isLoading && (
          <Empty icon={<Icon name="calendar" size={40} />} title={t('mealGone')}>
            <button className="btn primary wide" onClick={() => go({ name: 'meals' })}>
              {t('meals')}
            </button>
          </Empty>
        )}
      </Screen>
    );
  }

  const nameOfRow = (r: IngredientRow) => (r.item_id ? nameOf(r, lang) : (r.free_text ?? ''));
  const onList = (r: IngredientRow) =>
    r.item_id
      ? need.some((n) => n.item_id === r.item_id)
      : need.some((n) => !n.item_id && n.free_text && normalize(n.free_text) === normalize(r.free_text ?? ''));
  const missing = rows.filter((r) => isMissing(r) === true && !onList(r));
  const dayLabel = (d: string) => dateFmt(d, lang, { weekday: 'long', day: 'numeric', month: 'long' });

  async function putOnList(r: IngredientRow): Promise<string> {
    const amount = r.quantity ? `${numberFmt(r.quantity, lang)}${r.unit ? ` ${t(`unit_${r.unit}`)}` : ''}` : '';
    const forMeal = t('forMeal', { meal: entry!.name }) + (amount ? `: ${amount}` : '');
    return r.item_id
      ? addToList(ctx, { itemId: r.item_id, freeText: forMeal, quantity: listQuantity(r) })
      : addToList(ctx, { freeText: r.free_text ?? '', quantity: listQuantity(r) });
  }

  async function addAllMissing() {
    const ids: string[] = [];
    for (const r of missing) ids.push(await putOnList(r));
    toast(t('addedNToList', { n: numberFmt(ids.length, lang) }), async () => {
      for (const listId of ids) await removeFromList(ctx, listId);
    });
  }

  return (
    <Screen
      title={entry.name}
      footer={
        missing.length > 0 ? (
          <button className="btn primary big wide" onClick={() => void addAllMissing()}>
            {t('addAllMissing', { n: numberFmt(missing.length, lang) })}
          </button>
        ) : undefined
      }
    >
      <p className="meal-date">
        {entry.days > 1 ? t('dayRange', { from: dayLabel(entry.day), to: dayLabel(addDays(entry.day, entry.days - 1)) }) : dayLabel(entry.day)}
      </p>

      <div className="meal-days">
        <span className="field-label">{t('howManyDays')}</span>
        <Stepper
          value={entry.days}
          min={1}
          max={14}
          label={t('howManyDays')}
          onChange={(v) => void setPlannedMealDays(ctx, entry.id, v)}
        />
      </div>

      <div className="chips meal-actions">
        <button className="chip" onClick={() => setSheet('change')}>
          {t('changeMeal')}
        </button>
        <button className="chip" onClick={() => setSheet('move')}>
          {t('moveToDay')}
        </button>
        <button className="chip" onClick={() => setSheet('swap')}>
          <Icon name="swap" size={18} /> {t('swapWithDay')}
        </button>
        <button className="chip" onClick={() => setSheet('copy')}>
          <Icon name="plus" size={18} /> {t('copyToDay')}
        </button>
        <button className="chip" onClick={() => setSheet('edit')}>
          <Icon name="pencil" size={18} /> {t('editMeal')}
        </button>
      </div>

      <div className="meal-ing-head">
        <h2 className="section-title">{t('ingredientsOptional')}</h2>
        <span className="hint">{t('ingredientsKept')}</span>
      </div>

      <ul className="rows meal-ings">
        {rows.length === 0 && <li className="row meal-ing-empty hint">{t('noIngredients')}</li>}
        {rows.map((r) => (
          <IngredientLine
            key={r.id}
            row={r}
            name={nameOfRow(r)}
            onList={onList(r)}
            onAdd={async () => {
              const listId = await putOnList(r);
              toast(t('addedNameToList', { name: nameOfRow(r) }), () => removeFromList(ctx, listId));
            }}
            onRemove={async () => {
              await setMealIngredientDeleted(ctx, r.id, true);
              toast(t('ingredientRemoved'), () => setMealIngredientDeleted(ctx, r.id, false));
            }}
          />
        ))}
        <li className="row">
          <button className="row-main add-ing" onClick={() => setSheet('ingredient')}>
            <Icon name="plus" size={20} /> {t('addIngredient')}
          </button>
        </li>
      </ul>

      <button
        className="btn danger-ghost wide meal-remove"
        onClick={async () => {
          await setPlannedMealDeleted(ctx, entry.id, true);
          replace({ name: 'meals', day: entry.day });
          toast(t('mealRemoved'), () => setPlannedMealDeleted(ctx, entry.id, false));
        }}
      >
        <Icon name="close" size={20} /> {t('removeFromDay')}
      </button>

      {sheet === 'change' && (
        <MealChooser
          title={t('changeMeal')}
          onClose={() => setSheet(null)}
          onChoose={async (choice) => {
            const previous = await changePlannedMeal(ctx, entry.id, choice);
            setSheet(null);
            toast(t('saved'), async () => {
              if (previous) await changePlannedMeal(ctx, entry.id, { mealId: previous });
            });
          }}
        />
      )}

      {sheet === 'edit' && (
        <EditMeal mealId={entry.meal_id} name={entry.name} onClose={() => setSheet(null)} onDeleted={() => {
            setSheet(null);
            replace({ name: 'meals', day: entry.day });
          }} />
      )}

      {sheet === 'copy' && (
        <DayPicker
          title={t('copyToDay')}
          action={t('copyHere')}
          initial={addDays(entry.day, entry.days)}
          blocked={entry.day}
          onClose={() => setSheet(null)}
          onPick={async (day) => {
            setSheet(null);
            const copy = await copyPlannedMeal(ctx, entry.id, day);
            if (copy) toast(t('mealCopied', { day: dayLabel(day) }), () => setPlannedMealDeleted(ctx, copy, true));
          }}
        />
      )}

      {(sheet === 'move' || sheet === 'swap') && (
        <DayPicker
          title={sheet === 'move' ? t('moveToDay') : t('swapWithDay')}
          action={sheet === 'move' ? t('moveHere') : t('swapHere')}
          initial={entry.day}
          onClose={() => setSheet(null)}
          onPick={async (day) => {
            setSheet(null);
            if (sheet === 'move') {
              const previous = await movePlannedMeal(ctx, entry.id, day);
              toast(t('mealMoved', { day: dayLabel(day) }), () => (previous ? restorePlannedDays(ctx, [{ id: entry.id, day: previous }]) : undefined));
            } else {
              const moves = await swapPlannedMeal(ctx, entry.id, day);
              toast(t('mealsSwapped', { day: dayLabel(day) }), () => restorePlannedDays(ctx, moves));
            }
          }}
        />
      )}

      {sheet === 'ingredient' && (
        <Sheet title={t('addIngredient')} onClose={() => setSheet(null)}>
          <ItemPicker
            autoFocus
            selectedIds={rows.filter((r) => r.item_id).map((r) => r.item_id!)}
            onPick={async (i) => {
              if (rows.some((r) => r.item_id === i.id)) return;
              await addMealIngredient(ctx, entry.meal_id, { itemId: i.id, unit: i.tracking_mode === 'counted' ? 'piece' : null });
              toast(t('ingredientAdded', { name: nameOf(i, lang) }));
            }}
            onNew={async (name) => {
              await addMealIngredient(ctx, entry.meal_id, { freeText: name });
              toast(t('ingredientAdded', { name }));
            }}
          />
          <button className="btn primary big wide" onClick={() => setSheet(null)}>
            {t('done')}
          </button>
        </Sheet>
      )}
    </Screen>
  );
}

/** One ingredient: name and what is at home on top; amount, unit and "to the list" below. */
function IngredientLine({
  row,
  name,
  onList,
  onAdd,
  onRemove
}: {
  row: IngredientRow;
  name: string;
  onList: boolean;
  onAdd: () => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const t = useT();
  const lang = useLang();
  const { ctx } = useHousehold();
  const [amount, setAmount] = useState(row.quantity ? numberFmt(row.quantity, lang) : '');
  // Another phone (or undo) changed it: show the new amount.
  useEffect(() => setAmount(row.quantity ? numberFmt(row.quantity, lang) : ''), [row.quantity, lang]);

  const skipped = Boolean(row.excluded);
  const missing = isMissing(row);

  let have: string;
  if (!row.item_id || !row.tracking_mode) have = t('notTracked');
  else if (row.tracking_mode === 'level' && row.current_level) have = t('haveLevel', { level: t(`level_${row.current_level}`) });
  else if (missing === false && row.unit === 'piece' && row.quantity) have = t('haveEnough', { n: numberFmt(row.stock ?? 0, lang) });
  else have = t('haveN', { n: numberFmt(Math.max(0, row.stock ?? 0), lang) });

  async function saveAmount() {
    const value = parseQuantity(amount);
    if (value !== (row.quantity ?? null)) await updateMealIngredient(ctx, row.id, { quantity: value });
    else setAmount(row.quantity ? numberFmt(row.quantity, lang) : '');
  }

  return (
    <li className={`row meal-ing${skipped ? ' skipped' : ''}`}>
      <div className="meal-ing-top">
        <ItemArt nameEn={row.name_en} icon={row.icon} name={name} size={40} />
        <span className="row-text">
          <span className="row-title">{name}</span>
          <span className={`row-sub${skipped ? '' : missing === true ? ' danger' : missing === false ? ' ok' : ''}`}>{skipped ? t('skipped') : have}</span>
        </span>
        <button
          className="chip small"
          aria-pressed={skipped}
          aria-label={skipped ? t('bringBackName', { name }) : t('skipName', { name })}
          onClick={() => void updateMealIngredient(ctx, row.id, { excluded: skipped ? 0 : 1 })}
        >
          {skipped ? t('bringBack') : t('skip')}
        </button>
        <button className="icon-btn quiet" aria-label={t('removeName', { name })} onClick={() => void onRemove()}>
          <Icon name="close" size={20} />
        </button>
      </div>
      {!skipped && (
        <div className="meal-ing-bottom">
          <input
            className="meal-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onBlur={() => void saveAmount()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
            placeholder="–"
            aria-label={t('amountOf', { name })}
          />
          <select
            className="meal-unit"
            value={row.unit ?? ''}
            aria-label={t('unitOf', { name })}
            onChange={(e) => void updateMealIngredient(ctx, row.id, { unit: (e.target.value || null) as MealUnit | null })}
          >
            <option value="">{t('unit')}</option>
            {MEAL_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(`unit_${u}`)}
              </option>
            ))}
          </select>
          <span className="meal-ing-space" />
          {onList ? (
            <span className="on-list">
              <Icon name="check" size={18} /> {t('onTheList')}
            </span>
          ) : (
            <button className="btn small to-list" onClick={() => void onAdd()}>
              <Icon name="plus" size={18} /> {t('toList')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** Pick a day with the phone's own date picker; the calendar opens on the meal's current day. */
function DayPicker({
  title,
  action,
  initial,
  blocked = initial,
  onClose,
  onPick
}: {
  title: string;
  action: string;
  initial: string;
  /** The day it is already on: picking it would change nothing. */
  blocked?: string;
  onClose: () => void;
  onPick: (day: string) => void | Promise<void>;
}) {
  const t = useT();
  const [day, setDay] = useState(initial);
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (day && day !== blocked) void onPick(day);
        }}
      >
        <label className="field">
          <span className="field-label">{t('pickDay')}</span>
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
        </label>
        <button className="btn primary big wide" disabled={!day || day === blocked}>
          {action}
        </button>
      </form>
    </Sheet>
  );
}
