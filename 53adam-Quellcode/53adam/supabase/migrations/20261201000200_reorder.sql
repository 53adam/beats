create function public.move_beat(beat_id uuid, delta int)
returns table (id uuid, "position" int)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ordered_ids uuid[];
  current_index int;
  target_index int;
  target_id uuid;
begin
  if delta is null or delta not in (-1, 1) or not exists (
    select 1 from public.archive_admin where user_id = (select auth.uid())
  ) then
    raise exception 'Operation not permitted' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(530100);
  select array_agg(b.id order by b.position, b.id) into ordered_ids from public.beats b;
  current_index := array_position(ordered_ids, beat_id);
  target_index := current_index + delta;
  if current_index is null or target_index not between 1 and array_length(ordered_ids, 1) then
    return;
  end if;
  target_id := ordered_ids[target_index];
  ordered_ids[current_index] := target_id;
  ordered_ids[target_index] := beat_id;
  return query
    update public.beats b set position = ranked.ordinality::int - 1
    from unnest(ordered_ids) with ordinality as ranked(beat_uuid, ordinality)
    where b.id = ranked.beat_uuid and b.position <> ranked.ordinality::int - 1
    returning b.id, b.position;
end;
$$;
revoke all on function public.move_beat(uuid, int) from public, anon, authenticated;
grant execute on function public.move_beat(uuid, int) to authenticated;
