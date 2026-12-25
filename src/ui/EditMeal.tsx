import { useQuery } from '@powersync/react';
import { useState } from 'react';
import { useHousehold } from '../app/household';
import { deleteMeal, joinMeals, renameMeal, restoreMeal } from '../data/actions';
import { MY_MEALS } from '../data/queries';
import { numberFmt, useLang, useT } from '../i18n';
import { Icon } from './Icon';
import { normalize } from './search';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

export type MyMeal = { id: string; name: string; ingredient_count: number; times_planned: number; last_day: string | null };

/**
 * Fix a dish entered wrong: correct its name, or delete it. Giving it the name of another dish
 * joins the two, which is how a dish entered twice becomes one again. Everything can be undone.
 */
export function EditMeal({
  mealId,
  name,
  onClose,
  onChanged = onClose,
  onDeleted = onChanged
}: {
  mealId: string;
  name: string;
  onClose: () => void;
  /** After a change. Close every panel here: Undo cannot be tapped behind an open one. */
  onChanged?: () => void;
  onDeleted?: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const toast = useToast();
  const { ctx } = useHousehold();
  const { data: mine } = useQuery<MyMeal>(MY_MEALS, [ctx.householdId]);
  const [text, setText] = useState(name);
  const [busy, setBusy] = useState(false);

  const typed = text.trim();
  const twin = typed ? mine.find((m) => m.id !== mealId && normalize(m.name) === normalize(typed)) : undefined;
  const times = mine.find((m) => m.id === mealId)?.times_planned ?? 0;

  async function save() {
    if (!typed || busy) return;
    if (typed === name && !twin) return onClose();
    setBusy(true);
    try {
      if (twin) {
        const undo = await joinMeals(ctx, mealId, twin.id);
        toast(t('mealsJoined'), () => restoreMeal(ctx, undo));
      } else {
        await renameMeal(ctx, mealId, typed);
        toast(t('saved'), () => renameMeal(ctx, mealId, name));
      }
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const undo = await deleteMeal(ctx, mealId);
      onDeleted();
      toast(t('deletedNamed', { name }), () => restoreMeal(ctx, undo));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={t('editMeal')} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span className="field-label">{t('mealName')}</span>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={80} enterKeyHint="done" />
        </label>
        {twin && <p className="hint">{t('joinHint', { name: twin.name })}</p>}
        <button className="btn primary big wide" disabled={!typed || busy}>
          {twin ? t('joinMeals') : t('save')}
        </button>
      </form>
      <button className="btn danger-ghost wide meal-remove" onClick={() => void remove()} disabled={busy}>
        <Icon name="trash" size={20} /> {t('deleteMeal')}
      </button>
      <p className="hint">{times > 0 ? t('deleteMealHint', { n: numberFmt(times, lang) }) : t('deleteMealHintUnused')}</p>
    </Sheet>
  );
}
