-- One-time operation: run as a table owner in the Supabase SQL Editor.
-- Sync every device first and stop all writes until every device has synced again.
-- Apply the exercise-types migration before running this script.
begin;

lock table public.exercises, public.workout_exercises, public.workout_sets in access exclusive mode;

do $$
declare
  target public.exercises%rowtype;
  matches integer;
  changed_sets integer;
begin
  select count(*) into matches
  from public.exercises
  where name = U&'Farmer\2019s carry' and not is_deleted;
  if matches <> 1 then
    raise exception 'Expected exactly one active Farmer’s carry exercise; found %.', matches;
  end if;

  select * into strict target
  from public.exercises
  where name = U&'Farmer\2019s carry' and not is_deleted;
  if target.exercise_type <> 'standard' then
    raise exception 'Farmer’s carry must be standard; it may already have been converted.';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.exercises'::regclass
      and tgname = 'check_exercise_type_change' and tgenabled = 'O' and not tgisinternal
  ) then
    raise exception 'The exercise type protection is missing or not enabled.';
  end if;

  -- Preserve sync revisions and supply timestamps newer than the existing rows.
  perform set_config('gymlog.manual_sync', 'on', true);
  alter table public.exercises disable trigger check_exercise_type_change;

  update public.exercises
  set exercise_type = 'distance',
      updated_at = greatest(clock_timestamp(), updated_at + interval '1 millisecond')
  where id = target.id and user_id = target.user_id;

  update public.workout_sets s
  set distance_metres = 25,
      updated_at = greatest(clock_timestamp(), s.updated_at + interval '1 millisecond')
  from public.workout_exercises we
  where we.id = s.workout_exercise_id and we.user_id = s.user_id
    and we.exercise_id = target.id and we.user_id = target.user_id;
  get diagnostics changed_sets = row_count;

  alter table public.exercises enable trigger check_exercise_type_change;
  raise notice 'Converted Farmer’s carry and % sets, including deleted sets.', changed_sets;
end;
$$;

commit;
