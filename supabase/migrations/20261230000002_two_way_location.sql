-- =============================================================================
-- Location in both directions
--
-- Until now, only you could share a place. Now members can share one with you as well,
-- and you can ask them for it. As before, it is a place that a person chooses, for a time
-- that this person chooses. Nobody is tracked.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Saved places: everyone has their own
-- -----------------------------------------------------------------------------

alter table public.saved_places
  add column user_id uuid references public.profiles (id) on delete cascade default auth.uid();
update public.saved_places set user_id = public.owner_id();
alter table public.saved_places alter column user_id set not null;
create index saved_places_user on public.saved_places (user_id);

drop policy "saved places: owner reads" on public.saved_places;
drop policy "saved places: owner inserts" on public.saved_places;
drop policy "saved places: owner updates" on public.saved_places;
drop policy "saved places: owner deletes" on public.saved_places;
create policy "saved places: read own" on public.saved_places
  for select to authenticated using (user_id = auth.uid() and (select public.is_active_user()));
-- Version 1.0.0 of the app writes your places directly.
create policy "saved places: owner inserts" on public.saved_places
  for insert to authenticated with check (user_id = auth.uid() and (select public.is_owner()));
create policy "saved places: owner deletes" on public.saved_places
  for delete to authenticated using (user_id = auth.uid() and (select public.is_owner()));
revoke update on public.saved_places from authenticated;

create function public.save_place(
  p_label text,
  p_address text default null,
  p_latitude double precision default null,
  p_longitude double precision default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.require_feature('location');
  if nullif(trim(p_label), '') is null then
    raise exception 'label_required' using detail = 'Give the place a name.';
  end if;
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'invalid_coordinates' using detail = 'Give both latitude and longitude, or neither.';
  end if;
  if (select count(*) from public.saved_places where user_id = auth.uid()) >= 100 then
    raise exception 'too_many_places' using detail = 'You can save up to 100 places. Delete one first.';
  end if;
  insert into public.saved_places (user_id, label, address, latitude, longitude)
  values (auth.uid(), trim(p_label), nullif(trim(p_address), ''), p_latitude, p_longitude)
  returning id into v_id;
  return v_id;
end $$;

create function public.delete_place(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  delete from public.saved_places where id = p_id and user_id = auth.uid();
end $$;

-- -----------------------------------------------------------------------------
-- A member shares a place with you
-- -----------------------------------------------------------------------------

-- One place for each member: the newest takes the place of the one before.
create table public.member_locations (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  label text not null check (length(trim(label)) between 1 and 120),
  address text check (length(address) <= 300),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  note text check (length(note) <= 500),
  updated_at timestamptz not null default now(),
  -- When you can no longer see it. It is deleted soon after that.
  access_until timestamptz not null,
  check ((latitude is null) = (longitude is null))
);

-- Members you have asked, until they answer.
create table public.location_asks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  message text check (length(message) <= 500),
  created_at timestamptz not null default now()
);

create function public.share_my_location(
  p_label text,
  p_minutes int,
  p_address text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_until timestamptz := now() + make_interval(mins => p_minutes);
  v_note text := nullif(trim(p_note), '');
begin
  perform public.require_feature('location');
  if public.is_owner() then -- who has set_owner_location() for this
    raise exception 'not_allowed' using detail = 'Your account cannot use this function.';
  end if;
  if nullif(trim(p_label), '') is null then
    raise exception 'label_required' using detail = 'Give the place a name.';
  end if;
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'invalid_coordinates' using detail = 'Give both latitude and longitude, or neither.';
  end if;
  if p_minutes is null or p_minutes not between 5 and 10080 then
    raise exception 'invalid_duration' using detail = 'Choose between 5 minutes and 7 days.';
  end if;
  if length(v_note) > 500 then
    raise exception 'text_too_long' using detail = 'Please shorten the note.';
  end if;

  insert into public.member_locations (user_id, label, address, latitude, longitude, note, access_until)
  values (auth.uid(), trim(p_label), nullif(trim(p_address), ''), p_latitude, p_longitude, v_note, v_until)
  on conflict (user_id) do update set
    label = excluded.label,
    address = excluded.address,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    note = excluded.note,
    updated_at = now(),
    access_until = excluded.access_until;
  delete from public.location_asks where user_id = auth.uid();

  -- Without the place: notifications stay, and it does not.
  perform public.notify_owner(
    'Location shared with you',
    format('%s shares a location with you. You can see it until %s.', public.display_name(auth.uid()), public.fmt_ts(v_until)),
    null, 'location');
  perform public.audit('location.share', auth.uid(), jsonb_build_object('minutes', p_minutes));
end $$;

create function public.stop_my_location() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  delete from public.member_locations where user_id = auth.uid();
  if found then
    perform public.audit('location.stop', auth.uid());
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- You ask a member for a place
-- -----------------------------------------------------------------------------

create function public.ask_for_location(p_user_ids uuid[], p_message text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_message text := nullif(trim(p_message), '');
  v_users uuid[] := array(select distinct u from unnest(p_user_ids) as u);
  v_user uuid;
begin
  perform public.require_owner();
  if cardinality(v_users) = 0 then
    raise exception 'no_members' using detail = 'Choose at least one member.';
  end if;
  if length(v_message) > 500 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  if exists (
    select 1 from unnest(v_users) as u
    left join public.profiles p on p.id = u and p.role = 'member' and p.is_active and 'location' = any (p.features)
    where p.id is null
  ) then
    raise exception 'member_lacks_feature' using detail = 'Turn on Location for this member first.';
  end if;

  foreach v_user in array v_users loop
    insert into public.location_asks (user_id, message) values (v_user, v_message)
    on conflict (user_id) do update set message = excluded.message, created_at = now();
    perform public.notify(
      v_user,
      'Where are you?',
      format('%s asks for your location.', public.display_name(public.owner_id())) || coalesce(' ' || v_message, ''),
      null, null, 'location');
  end loop;
  perform public.audit('location.ask', null, jsonb_build_object('users', to_jsonb(v_users)));
end $$;

-- Members: say no. Then nothing is shared, also no place from before.
create function public.decline_location_ask(p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(trim(p_reason), '');
begin
  if not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  if length(v_reason) > 500 then
    raise exception 'text_too_long' using detail = 'Please shorten the reason.';
  end if;
  delete from public.location_asks where user_id = auth.uid();
  if not found then
    raise exception 'not_pending' using detail = 'This request was already decided or cancelled.';
  end if;
  delete from public.member_locations where user_id = auth.uid();
  perform public.notify_owner(
    'Location not shared',
    format('%s does not share a location with you now.', public.display_name(auth.uid())) || coalesce(' ' || v_reason, ''),
    null, 'location');
end $$;

-- Without the function, or with a disabled account, a member could not stop sharing any more.
create function public.handle_location_off() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.member_locations where user_id = new.id;
  delete from public.location_asks where user_id = new.id;
  return null;
end $$;

create trigger on_location_off
  after update of is_active, features on public.profiles
  for each row when (not new.is_active or not 'location' = any (new.features))
  execute function public.handle_location_off();

-- Owner: take the question back.
create function public.cancel_location_ask(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  delete from public.location_asks where user_id = p_user_id;
end $$;

-- =============================================================================
-- Who may read and call what
-- =============================================================================

alter table public.member_locations enable row level security;
alter table public.location_asks enable row level security;

create policy "member locations: read" on public.member_locations
  for select to authenticated
  using (
    ((select public.is_owner()) and access_until > now())
    or (user_id = auth.uid() and (select public.is_active_user())));

create policy "location asks: read" on public.location_asks
  for select to authenticated
  using ((select public.is_owner()) or (user_id = auth.uid() and (select public.is_active_user())));

revoke all on public.member_locations, public.location_asks from anon, authenticated;
grant select on public.member_locations, public.location_asks to authenticated;
grant all on public.member_locations, public.location_asks to service_role;

revoke execute on function public.handle_location_off() from public, anon, authenticated;
grant execute on function public.handle_location_off() to service_role;
revoke execute on function
  public.save_place(text, text, double precision, double precision),
  public.delete_place(uuid),
  public.share_my_location(text, int, text, double precision, double precision, text),
  public.stop_my_location(),
  public.ask_for_location(uuid[], text),
  public.decline_location_ask(text),
  public.cancel_location_ask(uuid)
from public, anon;
grant execute on function
  public.save_place(text, text, double precision, double precision),
  public.delete_place(uuid),
  public.share_my_location(text, int, text, double precision, double precision, text),
  public.stop_my_location(),
  public.ask_for_location(uuid[], text),
  public.decline_location_ask(text),
  public.cancel_location_ask(uuid)
to authenticated, service_role;

-- Places that you can no longer see are not kept.
do $$
begin
  perform cron.schedule('pizzicato-old-places', '*/15 * * * *', 'delete from public.member_locations where access_until <= now()');
exception when others then
  raise notice 'pg_cron is not available, so places are not deleted when their time is over: %', sqlerrm;
end $$;
