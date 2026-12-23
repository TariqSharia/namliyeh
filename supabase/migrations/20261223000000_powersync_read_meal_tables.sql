-- PowerSync reads the database with its own logins, which were given SELECT by hand when it was
-- set up. New tables need the same, or PowerSync refuses them ("permission denied for table").
-- The default privileges make every future table readable by PowerSync too.
-- The logins exist only on the live database, so this does nothing elsewhere (tests, local).
do $$
declare r text;
begin
  foreach r in array array['powersync_role', 'powersync_e1fa6e43c682078d29225191'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on public.meals, public.meal_ingredients, public.meal_plan_entries to %I', r);
      execute format('alter default privileges for role postgres in schema public grant select on tables to %I', r);
    end if;
  end loop;
end;
$$;
