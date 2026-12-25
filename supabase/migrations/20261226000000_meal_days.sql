-- A meal is often cooked once and eaten over several days in a row. `days` says how many,
-- starting at `day`. Its ingredients still count once.
alter table public.meal_plan_entries
  add column days smallint not null default 1 check (days between 1 and 14);
