begin;

alter table public.exercises add column exercise_type text not null default 'standard'
  check (exercise_type in ('standard', 'timed', 'distance'));
alter table public.workout_sets alter column weight drop not null, alter column reps drop not null;
alter table public.workout_sets add column duration_seconds integer check (duration_seconds > 0),
  add column distance_metres double precision check (distance_metres > 0 and distance_metres < 'Infinity'::double precision);

create function public.check_exercise_type_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.exercise_type := coalesce(new.exercise_type, 'standard');
  if tg_op = 'UPDATE' and new.exercise_type is distinct from old.exercise_type
    and exists (
      select 1 from public.workout_exercises e
      join public.workout_sets s on s.workout_exercise_id = e.id and s.user_id = e.user_id
      where e.exercise_id = old.id and e.user_id = old.user_id
    ) then
    raise exception 'Exercise type cannot be changed after sets have been logged.';
  end if;
  return new;
end;
$$;
create trigger check_exercise_type_change before insert or update on public.exercises
  for each row execute function public.check_exercise_type_change();

create function public.check_workout_set_type() returns trigger
language plpgsql set search_path = '' as $$
declare invalid boolean;
begin
  select exists (
    select 1 from public.workout_sets s
    join public.workout_exercises we on we.id = s.workout_exercise_id and we.user_id = s.user_id
    join public.exercises e on e.id = we.exercise_id and e.user_id = we.user_id
    where s.id = new.id and s.user_id = new.user_id and not (
      (e.exercise_type = 'timed' and s.duration_seconds is not null and s.weight is null and s.reps is null and s.distance_metres is null)
      or (e.exercise_type = 'standard' and s.weight is not null and s.reps is not null and s.duration_seconds is null and s.distance_metres is null)
      or (e.exercise_type = 'distance' and s.weight is not null and s.reps is not null and s.duration_seconds is null and s.distance_metres is not null)
    )
  ) into invalid;
  if invalid then raise exception 'Invalid workout set for exercise type.'; end if;
  return null;
end;
$$;
create constraint trigger check_workout_set_type after insert or update on public.workout_sets
  deferrable initially deferred for each row execute function public.check_workout_set_type();

create function public.check_workout_exercise_set_types() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.workout_exercises we
    join public.exercises e on e.id = we.exercise_id and e.user_id = we.user_id
    join public.workout_sets s on s.workout_exercise_id = we.id and s.user_id = we.user_id
    where we.id = new.id and we.user_id = new.user_id and not (
      (e.exercise_type = 'timed' and s.duration_seconds is not null and s.weight is null and s.reps is null and s.distance_metres is null)
      or (e.exercise_type = 'standard' and s.weight is not null and s.reps is not null and s.duration_seconds is null and s.distance_metres is null)
      or (e.exercise_type = 'distance' and s.weight is not null and s.reps is not null and s.duration_seconds is null and s.distance_metres is not null)
    )
  ) then raise exception 'Invalid workout set for exercise type.'; end if;
  return null;
end;
$$;
create constraint trigger check_workout_exercise_set_types after update on public.workout_exercises
  deferrable initially deferred for each row execute function public.check_workout_exercise_set_types();

commit;
