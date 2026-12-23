-- Meal plan: a calendar of what the home will cook, and each dish's ingredients.
-- A dish keeps ONE ingredient list per household: the last one entered. Choosing the dish
-- again fills it in; changing it changes the dish (no copy per day, no history rows).
-- Dishes are private to the household: every home makes them its own way and for its own size.

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 80),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index meals_household on public.meals (household_id);

create table public.meal_ingredients (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  meal_id uuid not null references public.meals (id) on delete restrict,
  -- A catalog item (so the app can show how many are at home), or any typed-in thing.
  item_id uuid references public.items (id) on delete restrict,
  free_text text check (free_text is null or length(btrim(free_text)) between 1 and 80),
  quantity double precision check (quantity is null or quantity > 0),
  unit text check (unit is null or unit in ('piece', 'kg', 'g', 'cup', 'spoon', 'litre', 'can', 'pack')),
  -- Kept on the dish but skipped: not counted and not put on the list, until brought back.
  excluded boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (item_id is not null or free_text is not null)
);
create index meal_ingredients_meal on public.meal_ingredients (meal_id);

create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete restrict,
  meal_id uuid not null references public.meals (id) on delete restrict,
  day date not null,
  added_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index meal_plan_entries_day on public.meal_plan_entries (household_id, day);

-- Rows stay inside one household: an ingredient or a plan day cannot point at another home's dish.
create or replace function public.check_same_household() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  parent_household uuid;
begin
  if tg_table_name = 'purchase_lines' then
    select household_id into parent_household from public.purchases where id = new.purchase_id;
  elsif tg_table_name = 'stock_movements' then
    select household_id into parent_household from public.batches where id = new.batch_id;
  elsif tg_table_name = 'household_item_labels' then
    select household_id into parent_household from public.household_items where id = new.household_item_id;
  elsif tg_table_name in ('meal_ingredients', 'meal_plan_entries') then
    select household_id into parent_household from public.meals where id = new.meal_id;
  end if;
  if parent_household is distinct from new.household_id then
    raise exception 'Row belongs to a different household' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_same_household() from public, anon, authenticated;

create trigger check_same_household before insert or update on public.meal_ingredients
  for each row execute function public.check_same_household();
create trigger check_same_household before insert or update on public.meal_plan_entries
  for each row execute function public.check_same_household();

create trigger touch_updated_at before update on public.meals
  for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.meal_ingredients
  for each row execute function public.touch_updated_at();
create trigger touch_updated_at before update on public.meal_plan_entries
  for each row execute function public.touch_updated_at();

-- Same rules as the other household tables: members read, add and edit; nobody hard-deletes.
do $$
declare t text;
begin
  foreach t in array array['meals', 'meal_ingredients', 'meal_plan_entries'] loop
    execute format($f$
      alter table public.%1$I enable row level security;
      revoke all on public.%1$I from anon, authenticated;
      grant select, insert, update on public.%1$I to authenticated;
      create policy "members read" on public.%1$I for select to authenticated using (public.is_member(household_id));
      create policy "members add" on public.%1$I for insert to authenticated with check (public.is_member(household_id));
      create policy "members edit" on public.%1$I for update to authenticated
        using (public.is_member(household_id)) with check (public.is_member(household_id));
    $f$, t);
  end loop;
end;
$$;

alter publication powersync add table public.meals, public.meal_ingredients, public.meal_plan_entries;
