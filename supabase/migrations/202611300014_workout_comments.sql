alter table public.settings add column workout_comment_options text[] not null
  default array['Strength limit', 'Core/lower back', 'Grip', 'Joint concerns'];

alter table public.workout_exercises add column comment text;

create function public.default_workout_comment_options() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.workout_comment_options is null then
    if tg_op = 'UPDATE' then
      new.workout_comment_options := old.workout_comment_options;
    else
      new.workout_comment_options := array['Strength limit', 'Core/lower back', 'Grip', 'Joint concerns'];
    end if;
  end if;
  return new;
end;
$$;
create trigger default_workout_comment_options before insert or update on public.settings
  for each row execute function public.default_workout_comment_options();
