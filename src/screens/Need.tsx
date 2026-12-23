import { useQuery } from '@powersync/react';
import { useState } from 'react';
import { useHousehold } from '../app/household';
import { go } from '../app/router';
import { addToList, removeFromList, updateListEntry } from '../data/actions';
import { NEED_TO_BUY } from '../data/queries';
import { nameOf, numberFmt, useLang, useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { ItemArt } from '../ui/ItemArt';
import { ItemPicker, type PickerItem } from '../ui/ItemPicker';
import { Empty, Screen } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { Stepper } from '../ui/Stepper';
import { useToast } from '../ui/Toast';
import { PREFILL_KEY } from './Buy';
import type { Level } from './Use';

type NeedRow = {
  source: 'auto' | 'manual';
  entry_id: string | null;
  item_id: string | null;
  name_en: string | null;
  name_ar: string | null;
  icon: string;
  stock: number | null;
  min_quantity: number | null;
  current_level: Level | null;
  tracking_mode: 'counted' | 'level' | null;
  /** Typed-in thing ("batteries"), or for a catalog item the details ("Almarai, 2 litres"). */
  free_text: string | null;
  quantity: number | null;
};

/** What the details step is open for: a new item from the picker, or a line already on the list. */
type Editing =
  | { kind: 'new'; item: PickerItem }
  | { kind: 'row'; row: NeedRow };

/** How many to buy when nobody said: enough to reach the minimum, else one. */
const suggestedQuantity = (r: Pick<NeedRow, 'quantity' | 'min_quantity' | 'stock'>) =>
  r.quantity ?? Math.max(1, (r.min_quantity ?? 1) - (r.stock ?? 0));

/** The list to take to the shop. Ran-out items appear by themselves; anything else can be added. */
export function Need() {
  const t = useT();
  const lang = useLang();
  const toast = useToast();
  const { ctx } = useHousehold();
  const { data: rows } = useQuery<NeedRow>(NEED_TO_BUY, [ctx.householdId]);
  const [adding, setAdding] = useState(false);
  const [freeText, setFreeText] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);

  const label = (r: NeedRow) => (r.item_id ? nameOf(r, lang) : (r.free_text ?? ''));
  const details = (r: NeedRow) => (r.item_id ? r.free_text : null);
  const onList = rows.filter((r) => r.item_id).map((r) => r.item_id!);

  function startTrip() {
    const lines = rows
      .filter((r) => r.item_id)
      .map((r) => ({
        key: crypto.randomUUID(),
        itemId: r.item_id,
        name: nameOf(r, lang),
        icon: r.icon,
        nameEn: r.name_en,
        quantity: suggestedQuantity(r),
        price: '',
        expiryType: 'none',
        printedExpiry: ''
      }));
    sessionStorage.setItem(PREFILL_KEY, JSON.stringify(lines));
    go({ name: 'buy' });
  }

  // Why it is on the list, when nobody wrote details.
  function reason(r: NeedRow) {
    if (r.source === 'manual') return r.item_id ? t('addedByHand') : null;
    if (r.tracking_mode === 'level' && r.current_level) return t(`level_${r.current_level}`);
    return t('haveOfMin', { n: numberFmt(r.stock ?? 0, lang), min: numberFmt(r.min_quantity ?? 0, lang) });
  }

  return (
    <Screen
      title={t('needToBuy')}
      footer={
        rows.some((r) => r.item_id) ? (
          <button className="btn primary big wide" onClick={startTrip}>
            <Icon name="bagCheck" /> {t('iBoughtThese')}
          </button>
        ) : undefined
      }
    >
      <button className="btn ghost wide" onClick={() => setAdding(true)}>
        <Icon name="plus" size={20} /> {t('addToList')}
      </button>

      {rows.length === 0 ? (
        <Empty icon={<Icon name="list" size={40} />} title={t('needNone')} />
      ) : (
        <ul className="rows checklist">
          {rows.map((r) => (
            <li key={r.entry_id ?? r.item_id} className="row">
              <button className="row-main" onClick={() => setEditing({ kind: 'row', row: r })} aria-label={t('editNeedName', { name: label(r) })}>
                <ItemArt nameEn={r.name_en} icon={r.icon} name={label(r)} size={44} />
                <span className="row-text">
                  <span className="row-title">{label(r)}</span>
                  {(details(r) || reason(r)) && <span className={`row-sub${details(r) ? ' need-details' : ''}`}>{details(r) || reason(r)}</span>}
                </span>
                {(r.quantity ?? 0) > 0 && <span className="need-qty">×{numberFmt(r.quantity!, lang)}</span>}
              </button>
              {r.entry_id && (
                <button
                  className="icon-btn quiet"
                  aria-label={t('removeName', { name: label(r) })}
                  onClick={async () => {
                    await removeFromList(ctx, r.entry_id!);
                    toast(t('removedFromList'));
                  }}
                >
                  <Icon name="close" size={20} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {adding && !editing && (
        <Sheet title={t('addToList')} onClose={() => setAdding(false)}>
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!freeText.trim()) return;
              await addToList(ctx, { freeText });
              toast(t('addedNameToList', { name: freeText.trim() }));
              setFreeText('');
            }}
          >
            <input value={freeText} onChange={(e) => setFreeText(e.target.value)} placeholder={t('writeAnything')} aria-label={t('writeAnything')} />
            <button className="btn primary" disabled={!freeText.trim()}>
              {t('add')}
            </button>
          </form>
          <p className="hint">{t('pickToAddHint')}</p>
          <ItemPicker
            selectedIds={onList}
            onPick={(i) => {
              // Already on the list: open that line (change how many) instead of adding it twice.
              const existing = rows.find((r) => r.item_id === i.id);
              setEditing(existing ? { kind: 'row', row: existing } : { kind: 'new', item: i });
            }}
          />
        </Sheet>
      )}

      {editing && (
        <NeedDetails
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            toast(message);
          }}
        />
      )}
    </Screen>
  );
}

/**
 * The one step between choosing something and it being on the list: how many, and anything that
 * says exactly which one ("Almarai, 2 litres", "the big bag"). Both are optional; the big button
 * works straight away, so adding stays one tap more than before, not a form.
 */
function NeedDetails({ editing, onClose, onSaved }: { editing: Editing; onClose: () => void; onSaved: (message: string) => void }) {
  const t = useT();
  const lang = useLang();
  const { ctx } = useHousehold();
  const toast = useToast();

  const row = editing.kind === 'row' ? editing.row : null;
  const itemId = editing.kind === 'new' ? editing.item.id : row!.item_id;
  const isTyped = !itemId;
  const name = editing.kind === 'new' ? nameOf(editing.item, lang) : row!.item_id ? nameOf(row!, lang) : (row!.free_text ?? '');
  const art = editing.kind === 'new' ? editing.item : row!;

  const [quantity, setQuantity] = useState(() => (row ? suggestedQuantity(row) : 1));
  // For a typed-in thing the text IS its name; for a catalog item it is the details.
  const [text, setText] = useState(() => (row?.free_text ?? ''));

  async function save() {
    if (isTyped && !text.trim()) return;
    if (editing.kind === 'new' || !row!.entry_id) {
      await addToList(ctx, { itemId: itemId ?? undefined, freeText: text, quantity });
      onSaved(t('addedNameToList', { name }));
    } else {
      await updateListEntry(ctx, row!.entry_id, { freeText: text, quantity });
      onSaved(t('saved'));
    }
  }

  return (
    <Sheet title={name} onClose={onClose}>
      <form
        className="need-details-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="need-details-head">
          <ItemArt nameEn={art.name_en} icon={art.icon} name={name} size={56} />
          {row?.source === 'auto' && <p className="hint">{t('needAutoHint')}</p>}
        </div>

        <div className="field">
          <span className="field-label">{t('howMany')}</span>
          <Stepper value={quantity} min={1} onChange={setQuantity} label={t('howMany')} />
        </div>

        <label className="field">
          <span className="field-label">{isTyped ? t('whatToBuy') : t('whichExactly')}</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={isTyped ? t('writeAnything') : t('whichExactlyExample')} maxLength={120} />
        </label>

        <button className="btn primary big wide" disabled={isTyped && !text.trim()}>
          {editing.kind === 'new' || !row?.entry_id ? t('addToList') : t('save')}
        </button>

        {itemId && (
          <button type="button" className="link" onClick={() => go({ name: 'item', id: itemId })}>
            {t('openItem')}
          </button>
        )}
        {row?.entry_id && (
          <button
            type="button"
            className="btn danger-ghost wide"
            onClick={async () => {
              await removeFromList(ctx, row.entry_id!);
              onClose();
              toast(t('removedFromList'));
            }}
          >
            <Icon name="close" size={20} /> {t('removeFromListName', { name })}
          </button>
        )}
      </form>
    </Sheet>
  );
}
