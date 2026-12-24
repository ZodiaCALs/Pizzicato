-- =============================================================================
-- Pizzicato database
--
-- One owner (you) and member accounts you create. Members use four functions:
--   rooms     request to enter a room; you approve with an unlock window
--   files     view files you share with them (files are stored in this database)
--   location  ask to see the location you chose to share; you approve for a time
--   rentals   apply to borrow items from your catalog
--
-- Security model
--   * Every table has row level security (RLS). Members can only read their own
--     data, and only from the one device their account is signed in on.
--   * Members never write tables directly. Every change goes through a function
--     below that checks permissions explicitly (security definer functions).
--   * One device per account: the newest sign-in wins. The app calls
--     register_device() after signing in; every other session of that account
--     then loses access immediately.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------

create type public.user_role as enum ('owner', 'member');
create type public.app_feature as enum ('rooms', 'files', 'location', 'rentals');
create type public.request_kind as enum ('room', 'location', 'rental');
create type public.request_status as enum ('pending', 'approved', 'rejected', 'cancelled');

-- -----------------------------------------------------------------------------
-- Settings
-- -----------------------------------------------------------------------------

-- Usernames are stored by the sign-in service as <username>@<login domain>.
-- No email is ever sent to these addresses. The app uses the same domain.
create function public.login_domain() returns text
language sql immutable set search_path = '' as $$
  select 'pizzicato.invalid'
$$;

create table public.app_settings (
  id boolean primary key default true check (id),
  -- Time zone used for dates in notification texts. Set from the owner's phone.
  timezone text not null default 'UTC',
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (true);

-- -----------------------------------------------------------------------------
-- Accounts
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$'),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  role public.user_role not null default 'member',
  -- Which of the four functions this account may use (the owner has all).
  features public.app_feature[] not null default '{}',
  is_active boolean not null default true,
  -- Sessions that signed in before this moment can never register again.
  sessions_revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- At most one owner.
create unique index profiles_single_owner on public.profiles (role) where role = 'owner';

-- The one device each account is signed in on.
create table public.device_sessions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  session_id uuid not null,
  device_id text not null check (length(device_id) between 8 and 200),
  device_name text check (length(device_name) <= 200),
  auth_time timestamptz not null,
  signed_in_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Session helpers (used by policies and functions)
-- -----------------------------------------------------------------------------

create function public.current_session_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif(auth.jwt() ->> 'session_id', '')::uuid
$$;

-- When the current session signed in (password check time), from the token.
create function public.current_auth_time() returns timestamptz
language sql stable set search_path = '' as $$
  select coalesce(
    (select to_timestamp(max((m ->> 'timestamp')::double precision))
       from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as m),
    to_timestamp((auth.jwt() ->> 'iat')::double precision)
  )
$$;

-- True when the caller's account is active and this is its registered device.
create function public.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.device_sessions d on d.user_id = p.id
    where p.id = auth.uid()
      and p.is_active
      and d.session_id = public.current_session_id()
  )
$$;

create function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.device_sessions d on d.user_id = p.id
    where p.id = auth.uid()
      and p.is_active
      and p.role = 'owner'
      and d.session_id = public.current_session_id()
  )
$$;

create function public.has_feature(p_feature public.app_feature) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.device_sessions d on d.user_id = p.id
    where p.id = auth.uid()
      and p.is_active
      and d.session_id = public.current_session_id()
      and (p.role = 'owner' or p_feature = any (p.features))
  )
$$;

create function public.require_owner() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() then
    raise exception 'not_allowed' using detail = 'Only the owner can do this.';
  end if;
end $$;

create function public.require_feature(p_feature public.app_feature) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_feature(p_feature) then
    raise exception 'not_allowed' using detail = 'Your account cannot use this function.';
  end if;
end $$;

create function public.display_name(p_user_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.display_name from public.profiles p where p.id = p_user_id), 'Someone')
$$;

create function public.owner_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.role = 'owner' limit 1
$$;

-- -----------------------------------------------------------------------------
-- Formatting helpers for notification texts
-- -----------------------------------------------------------------------------

create function public.local_ts(p_ts timestamptz) returns timestamp
language sql stable set search_path = '' as $$
  select p_ts at time zone coalesce((select s.timezone from public.app_settings s where s.id), 'UTC')
$$;

create function public.fmt_ts(p_ts timestamptz) returns text
language sql stable set search_path = '' as $$
  select to_char(public.local_ts(p_ts), 'Dy DD Mon HH24:MI')
$$;

create function public.fmt_range(p_from timestamptz, p_until timestamptz) returns text
language sql stable set search_path = '' as $$
  select case
    when public.local_ts(p_from)::date = public.local_ts(p_until)::date
      then public.fmt_ts(p_from) || '–' || to_char(public.local_ts(p_until), 'HH24:MI')
    else public.fmt_ts(p_from) || ' – ' || public.fmt_ts(p_until)
  end
$$;

create function public.fmt_minutes(p_minutes int) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_minutes < 60 then p_minutes || ' min'
    when p_minutes % 1440 = 0 then (p_minutes / 1440) || case when p_minutes = 1440 then ' day' else ' days' end
    when p_minutes % 60 = 0 then (p_minutes / 60) || ' h'
    else (p_minutes / 60) || ' h ' || (p_minutes % 60) || ' min'
  end
$$;

-- -----------------------------------------------------------------------------
-- Notifications and audit log
-- -----------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text,
  request_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created on public.notifications (user_id, created_at desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_id uuid,
  details jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_created on public.audit_log (created_at desc);

create function public.notify(p_user_id uuid, p_title text, p_body text, p_request_id uuid default null)
returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, request_id)
  select p_user_id, p_title, p_body, p_request_id
  where p_user_id is not null
$$;

create function public.notify_owner(p_title text, p_body text, p_request_id uuid default null)
returns void
language sql security definer set search_path = '' as $$
  select public.notify(public.owner_id(), p_title, p_body, p_request_id)
$$;

create function public.audit(p_action text, p_target_id uuid default null, p_details jsonb default null)
returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, action, target_id, details)
  values (auth.uid(), p_action, p_target_id, p_details)
$$;

-- -----------------------------------------------------------------------------
-- Profile creation: every new sign-in account gets a profile.
-- The very first account becomes the owner.
-- -----------------------------------------------------------------------------

create function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_domain text := public.login_domain();
  v_email text := lower(coalesce(new.email, ''));
  v_username text;
  v_first boolean;
begin
  if right(v_email, length(v_domain) + 1) <> '@' || v_domain then
    raise exception 'Pizzicato accounts must use the email form <username>@%', v_domain;
  end if;
  v_username := split_part(v_email, '@', 1);
  if v_username !~ '^[a-z0-9][a-z0-9_.-]{2,31}$' then
    raise exception 'Usernames are 3-32 characters: a-z, 0-9, dot, dash or underscore';
  end if;
  v_first := not exists (select 1 from public.profiles);
  insert into public.profiles (id, username, display_name, role, features)
  values (
    new.id,
    v_username,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), v_username), 80),
    case when v_first then 'owner'::public.user_role else 'member'::public.user_role end,
    case when v_first then '{rooms,files,location,rentals}'::public.app_feature[]
         else '{}'::public.app_feature[] end
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- Device registration (one device per account)
-- -----------------------------------------------------------------------------

create function public.profile_json(p public.profiles) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'role', p.role,
    'features', to_jsonb(p.features)
  )
$$;

-- Called by the app right after signing in, and again on every app start.
-- The newest sign-in becomes the account's device; older sessions lose access.
create function public.register_device(
  p_device_id text,
  p_device_name text default null,
  p_timezone text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := public.current_session_id();
  v_auth_time timestamptz := public.current_auth_time();
  v_profile public.profiles;
  v_device public.device_sessions;
  v_has_device boolean;
begin
  if v_uid is null or v_sid is null then
    raise exception 'not_signed_in' using detail = 'Please sign in.';
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'no_profile' using detail = 'This account has no Pizzicato profile.';
  end if;
  if not v_profile.is_active then
    raise exception 'account_disabled' using detail = 'This account has been disabled by the owner.';
  end if;
  if v_profile.sessions_revoked_at is not null and v_auth_time <= v_profile.sessions_revoked_at then
    raise exception 'session_revoked' using detail = 'You were signed out. Please sign in again.';
  end if;
  if p_device_id is null or length(p_device_id) not between 8 and 200 then
    raise exception 'invalid_device' using detail = 'This device could not be identified.';
  end if;

  select * into v_device from public.device_sessions where user_id = v_uid;
  v_has_device := found;
  if v_has_device and v_device.session_id <> v_sid and v_device.auth_time > v_auth_time then
    raise exception 'session_replaced'
      using detail = 'Your account was signed in on another device.';
  end if;
  -- A session that was ended on the server (signed out) cannot come back,
  -- even while its token has not expired yet.
  begin
    if not exists (select 1 from auth.sessions s where s.id = v_sid and s.user_id = v_uid) then
      raise exception 'signed_out' using detail = 'You were signed out. Please sign in again.';
    end if;
  exception when insufficient_privilege then
    null; -- the device check in every policy still applies
  end;

  if not v_has_device or v_device.session_id <> v_sid then
    insert into public.device_sessions (user_id, session_id, device_id, device_name, auth_time)
    values (v_uid, v_sid, p_device_id, left(p_device_name, 200), v_auth_time)
    on conflict (user_id) do update set
      session_id = excluded.session_id,
      device_id = excluded.device_id,
      device_name = excluded.device_name,
      auth_time = excluded.auth_time,
      signed_in_at = now(),
      last_seen_at = now();

    -- End every other session of this account, so other devices cannot refresh.
    begin
      delete from auth.sessions s where s.user_id = v_uid and s.id <> v_sid;
    exception when insufficient_privilege then
      null; -- the device check in every policy already locks them out
    end;

    perform public.audit('device.sign_in', v_uid, jsonb_build_object('device', left(p_device_name, 200)));
  else
    update public.device_sessions set last_seen_at = now() where user_id = v_uid;
  end if;

  if v_profile.role = 'owner' and p_timezone is not null
     and exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    update public.app_settings set timezone = p_timezone, updated_at = now()
    where id and timezone <> p_timezone;
  end if;

  return public.profile_json(v_profile);
end $$;

-- Lets the app find out why it lost access.
create function public.whoami() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_device public.device_sessions;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'signed_out');
  end if;
  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    return jsonb_build_object('status', 'no_profile');
  end if;
  if not v_profile.is_active then
    return jsonb_build_object('status', 'disabled');
  end if;
  select * into v_device from public.device_sessions where user_id = v_uid;
  if not found then
    return jsonb_build_object('status', case
      when v_profile.sessions_revoked_at is not null
       and public.current_auth_time() <= v_profile.sessions_revoked_at
      then 'signed_out_by_owner' else 'unregistered' end);
  end if;
  if v_device.session_id is distinct from public.current_session_id() then
    return jsonb_build_object(
      'status', case when v_profile.sessions_revoked_at is not null
                      and public.current_auth_time() <= v_profile.sessions_revoked_at
                     then 'signed_out_by_owner' else 'replaced' end,
      'device_name', v_device.device_name,
      'signed_in_at', v_device.signed_in_at
    );
  end if;
  update public.device_sessions set last_seen_at = now()
  where user_id = v_uid and last_seen_at < now() - interval '1 minute';
  return jsonb_build_object('status', 'ok', 'profile', public.profile_json(v_profile));
end $$;

-- Called by the app when you sign out: frees the account's device slot and
-- ends this session on the server. Other sessions are not touched.
create function public.release_device() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := public.current_session_id();
begin
  if v_uid is null or v_sid is null then
    return;
  end if;
  delete from public.device_sessions where user_id = v_uid and session_id = v_sid;
  begin
    delete from auth.sessions where id = v_sid and user_id = v_uid;
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- Owner: sign an account out of its device (it must sign in again).
create function public.owner_sign_out_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  if p_user_id = auth.uid() then
    raise exception 'not_allowed' using detail = 'You cannot sign yourself out from here.';
  end if;
  update public.profiles set sessions_revoked_at = now() where id = p_user_id;
  if not found then
    raise exception 'account_not_found' using detail = 'This account does not exist.';
  end if;
  delete from public.device_sessions where user_id = p_user_id;
  begin
    delete from auth.sessions where user_id = p_user_id;
  exception when insufficient_privilege then
    null;
  end;
  perform public.audit('account.sign_out', p_user_id);
end $$;

-- Owner: enable or disable a member account.
create function public.owner_set_active(p_user_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  update public.profiles
  set is_active = p_active,
      sessions_revoked_at = case when p_active then sessions_revoked_at else now() end
  where id = p_user_id and role = 'member';
  if not found then
    raise exception 'account_not_found' using detail = 'No member account with this id.';
  end if;
  if not p_active then
    delete from public.device_sessions where user_id = p_user_id;
    begin
      delete from auth.sessions where user_id = p_user_id;
    exception when insufficient_privilege then
      null;
    end;
  end if;
  perform public.audit(case when p_active then 'account.enable' else 'account.disable' end, p_user_id);
end $$;

-- Owner: rename an account or change which functions a member may use.
create function public.owner_update_account(
  p_user_id uuid,
  p_display_name text default null,
  p_features public.app_feature[] default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  if p_display_name is not null and length(trim(p_display_name)) not between 1 and 80 then
    raise exception 'invalid_name' using detail = 'Names are 1-80 characters.';
  end if;
  update public.profiles
  set display_name = coalesce(trim(p_display_name), display_name),
      features = case
        when role <> 'member' or p_features is null then features
        else (select coalesce(array_agg(distinct f order by f), '{}') from unnest(p_features) f)
      end
  where id = p_user_id;
  if not found then
    raise exception 'account_not_found' using detail = 'This account does not exist.';
  end if;
  perform public.audit('account.update', p_user_id,
    jsonb_build_object('display_name', p_display_name, 'features', to_jsonb(p_features)));
end $$;

-- -----------------------------------------------------------------------------
-- Requests (shared by rooms, location and rentals)
-- -----------------------------------------------------------------------------

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  kind public.request_kind not null,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  status public.request_status not null default 'pending',
  -- The member's purpose or reason.
  purpose text check (length(purpose) <= 2000),
  -- Your message: approval note or rejection reason.
  response text check (length(response) <= 2000),
  decided_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index requests_requester on public.requests (requester_id, created_at desc);
create index requests_status on public.requests (status, created_at);

alter table public.notifications
  add constraint notifications_request_fk
  foreign key (request_id) references public.requests (id) on delete set null;

-- -----------------------------------------------------------------------------
-- Rooms
-- -----------------------------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  description text check (length(description) <= 2000),
  capacity int check (capacity between 1 and 10000),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index rooms_name_unique on public.rooms (lower(name));

create table public.room_requests (
  request_id uuid primary key references public.requests (id) on delete cascade,
  room_id uuid references public.rooms (id) on delete set null,
  room_name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  visitor_count int not null check (visitor_count between 1 and 10000),
  visitor_names text check (length(visitor_names) <= 2000),
  -- [{ "name": "...", "quantity": 1, "direction": "in" | "out" }]
  items_moved jsonb not null default '[]'::jsonb check (jsonb_typeof(items_moved) = 'array'),
  -- Set when approved: when the room is unlocked for this visit.
  unlock_from timestamptz,
  unlock_until timestamptz,
  reminded_at timestamptz,
  check (ends_at > starts_at),
  check ((unlock_from is null) = (unlock_until is null)),
  check (unlock_until is null or unlock_until > unlock_from)
);
create index room_requests_room on public.room_requests (room_id, unlock_from);

create function public.clean_items_moved(p_items jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_item jsonb;
  v_name text;
  v_quantity int;
  v_direction text;
begin
  if p_items is null or jsonb_typeof(p_items) = 'null' then
    return v_out;
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_items_moved' using detail = 'List up to 50 items.';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'invalid_items_moved' using detail = 'Each item needs a name.';
    end if;
    v_name := trim(v_item ->> 'name');
    v_direction := coalesce(v_item ->> 'direction', 'in');
    if coalesce(v_item ->> 'quantity', '1') !~ '^[0-9]{1,6}$' then
      raise exception 'invalid_items_moved' using detail = 'Quantities are whole numbers.';
    end if;
    v_quantity := coalesce((v_item ->> 'quantity')::int, 1);
    if v_name is null or v_name = '' or length(v_name) > 120
       or v_quantity not between 1 and 100000
       or v_direction not in ('in', 'out') then
      raise exception 'invalid_items_moved' using detail = 'Check the names and quantities of moved items.';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'name', v_name, 'quantity', v_quantity, 'direction', v_direction));
  end loop;
  return v_out;
end $$;

-- Approved visits that overlap a time window (owner view, with names).
create function public.room_conflicts(
  p_room_id uuid,
  p_from timestamptz,
  p_until timestamptz,
  p_exclude_request_id uuid default null
) returns table (request_id uuid, requester_name text, unlock_from timestamptz, unlock_until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_owner();
  return query
    select r.id, public.display_name(r.requester_id), rr.unlock_from, rr.unlock_until
    from public.room_requests rr
    join public.requests r on r.id = rr.request_id
    where rr.room_id = p_room_id
      and r.status = 'approved'
      and r.id is distinct from p_exclude_request_id
      and tstzrange(rr.unlock_from, rr.unlock_until) && tstzrange(p_from, p_until)
    order by rr.unlock_from;
end $$;

-- Busy times of a room (member view, no names), to help pick a time.
create function public.room_busy_slots(p_room_id uuid, p_from timestamptz, p_until timestamptz)
returns table (unlock_from timestamptz, unlock_until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_feature('rooms');
  if p_until - p_from > interval '93 days' then
    raise exception 'invalid_time_range' using detail = 'Ask for at most three months at a time.';
  end if;
  return query
    select rr.unlock_from, rr.unlock_until
    from public.room_requests rr
    join public.requests r on r.id = rr.request_id
    where rr.room_id = p_room_id
      and r.status = 'approved'
      and tstzrange(rr.unlock_from, rr.unlock_until) && tstzrange(p_from, p_until)
    order by rr.unlock_from;
end $$;

create function public.submit_room_request(
  p_room_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_purpose text,
  p_visitor_count int,
  p_visitor_names text default null,
  p_items_moved jsonb default '[]'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_room public.rooms;
  v_items jsonb;
  v_id uuid;
begin
  perform public.require_feature('rooms');
  select * into v_room from public.rooms where id = p_room_id and is_active;
  if not found then
    raise exception 'room_not_found' using detail = 'This room is not available.';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'invalid_time_range' using detail = 'The end time must be after the start time.';
  end if;
  if p_starts_at < now() - interval '5 minutes' then
    raise exception 'starts_in_past' using detail = 'The start time has already passed.';
  end if;
  if p_starts_at > now() + interval '1 year' then
    raise exception 'too_far_ahead' using detail = 'Requests can be at most one year ahead.';
  end if;
  if p_ends_at - p_starts_at > interval '30 days' then
    raise exception 'too_long' using detail = 'A visit can last at most 30 days.';
  end if;
  if nullif(trim(p_purpose), '') is null then
    raise exception 'purpose_required' using detail = 'Please give the purpose of the visit.';
  end if;
  if length(p_purpose) > 2000 or length(p_visitor_names) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the text (2000 characters max).';
  end if;
  if p_visitor_count is null or p_visitor_count < 1 or p_visitor_count > 10000 then
    raise exception 'invalid_visitor_count' using detail = 'The number of visitors must be at least 1.';
  end if;
  if v_room.capacity is not null and p_visitor_count > v_room.capacity then
    raise exception 'over_capacity'
      using detail = format('%s holds at most %s people.', v_room.name, v_room.capacity);
  end if;
  v_items := public.clean_items_moved(p_items_moved);

  insert into public.requests (kind, requester_id, purpose)
  values ('room', auth.uid(), trim(p_purpose))
  returning id into v_id;

  insert into public.room_requests
    (request_id, room_id, room_name, starts_at, ends_at, visitor_count, visitor_names, items_moved)
  values
    (v_id, v_room.id, v_room.name, p_starts_at, p_ends_at, p_visitor_count,
     nullif(trim(p_visitor_names), ''), v_items);

  perform public.notify_owner(
    'New room request',
    format('%s · %s · %s · %s visitor(s)', public.display_name(auth.uid()), v_room.name,
           public.fmt_range(p_starts_at, p_ends_at), p_visitor_count),
    v_id);
  return v_id;
end $$;

create function public.approve_room_request(
  p_request_id uuid,
  p_unlock_from timestamptz default null,
  p_unlock_until timestamptz default null,
  p_message text default null,
  p_force boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_room_request public.room_requests;
  v_from timestamptz;
  v_until timestamptz;
  v_conflicts int;
  v_message text := nullif(trim(p_message), '');
begin
  perform public.require_owner();
  select * into v_request from public.requests where id = p_request_id and kind = 'room' for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'not_pending' using detail = 'This request was already decided or cancelled.';
  end if;
  select * into v_room_request from public.room_requests where request_id = p_request_id;
  v_from := coalesce(p_unlock_from, v_room_request.starts_at);
  v_until := coalesce(p_unlock_until, v_room_request.ends_at);
  if v_until <= v_from then
    raise exception 'invalid_time_range' using detail = 'The unlock end must be after its start.';
  end if;
  if v_until <= now() then
    raise exception 'window_in_past' using detail = 'This unlock window has already ended.';
  end if;
  if length(v_message) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  if not coalesce(p_force, false) and v_room_request.room_id is not null then
    select count(*) into v_conflicts
    from public.room_conflicts(v_room_request.room_id, v_from, v_until, p_request_id);
    if v_conflicts > 0 then
      raise exception 'room_conflict'
        using detail = format('%s approved visit(s) overlap this time.', v_conflicts);
    end if;
  end if;

  update public.room_requests
  set unlock_from = v_from, unlock_until = v_until
  where request_id = p_request_id;

  update public.requests
  set status = 'approved', response = v_message, decided_at = now(), updated_at = now()
  where id = p_request_id;

  perform public.notify(
    v_request.requester_id,
    'Room request approved',
    format('%s is unlocked %s.', v_room_request.room_name, public.fmt_range(v_from, v_until))
      || coalesce(' ' || v_message, ''),
    p_request_id);
  perform public.audit('request.approve', p_request_id, jsonb_build_object('kind', 'room'));
end $$;

-- -----------------------------------------------------------------------------
-- Location (you choose what to share; it is not tracked)
-- -----------------------------------------------------------------------------

create table public.owner_location (
  id boolean primary key default true check (id),
  label text not null check (length(trim(label)) between 1 and 120),
  address text check (length(address) <= 300),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  note text check (length(note) <= 500),
  updated_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null))
);

-- Places you can pick quickly.
create table public.saved_places (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(trim(label)) between 1 and 120),
  address text check (length(address) <= 300),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  created_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null))
);

create table public.location_requests (
  request_id uuid primary key references public.requests (id) on delete cascade,
  requested_minutes int not null check (requested_minutes between 5 and 10080),
  -- Set when approved: when this member may see your location.
  access_from timestamptz,
  access_until timestamptz,
  revoked_at timestamptz,
  check ((access_from is null) = (access_until is null))
);

create function public.submit_location_request(p_minutes int, p_reason text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.require_feature('location');
  if p_minutes is null or p_minutes not between 5 and 10080 then
    raise exception 'invalid_duration' using detail = 'Choose between 5 minutes and 7 days.';
  end if;
  if length(p_reason) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the reason.';
  end if;
  if exists (
    select 1 from public.requests r
    where r.requester_id = auth.uid() and r.kind = 'location' and r.status = 'pending'
  ) then
    raise exception 'already_pending' using detail = 'You already have a location request waiting.';
  end if;

  insert into public.requests (kind, requester_id, purpose)
  values ('location', auth.uid(), nullif(trim(p_reason), ''))
  returning id into v_id;
  insert into public.location_requests (request_id, requested_minutes) values (v_id, p_minutes);

  perform public.notify_owner(
    'Location request',
    format('%s asks to see your location for %s.', public.display_name(auth.uid()), public.fmt_minutes(p_minutes))
      || coalesce(' Reason: ' || nullif(trim(p_reason), ''), ''),
    v_id);
  return v_id;
end $$;

create function public.approve_location_request(
  p_request_id uuid,
  p_minutes int default null,
  p_message text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_minutes int;
  v_until timestamptz;
  v_message text := nullif(trim(p_message), '');
begin
  perform public.require_owner();
  select * into v_request from public.requests where id = p_request_id and kind = 'location' for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'not_pending' using detail = 'This request was already decided or cancelled.';
  end if;
  select coalesce(p_minutes, lr.requested_minutes) into v_minutes
  from public.location_requests lr where lr.request_id = p_request_id;
  if v_minutes not between 5 and 10080 then
    raise exception 'invalid_duration' using detail = 'Choose between 5 minutes and 7 days.';
  end if;
  if length(v_message) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  v_until := now() + make_interval(mins => v_minutes);

  update public.location_requests
  set access_from = now(), access_until = v_until
  where request_id = p_request_id;
  update public.requests
  set status = 'approved', response = v_message, decided_at = now(), updated_at = now()
  where id = p_request_id;

  perform public.notify(
    v_request.requester_id,
    'Location shared with you',
    format('You can see %s''s location until %s.', public.display_name(public.owner_id()), public.fmt_ts(v_until))
      || coalesce(' ' || v_message, ''),
    p_request_id);
  perform public.audit('request.approve', p_request_id, jsonb_build_object('kind', 'location', 'minutes', v_minutes));
end $$;

-- Owner: share your location with a member without being asked.
create function public.grant_location_access(
  p_user_id uuid,
  p_minutes int,
  p_message text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_until timestamptz;
  v_message text := nullif(trim(p_message), '');
begin
  perform public.require_owner();
  if not exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role = 'member' and p.is_active and 'location' = any (p.features)
  ) then
    raise exception 'member_lacks_feature'
      using detail = 'Turn on Location for this member first.';
  end if;
  if p_minutes is null or p_minutes not between 5 and 10080 then
    raise exception 'invalid_duration' using detail = 'Choose between 5 minutes and 7 days.';
  end if;
  if length(v_message) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  v_until := now() + make_interval(mins => p_minutes);

  insert into public.requests (kind, requester_id, status, response, decided_at)
  values ('location', p_user_id, 'approved', v_message, now())
  returning id into v_id;
  insert into public.location_requests (request_id, requested_minutes, access_from, access_until)
  values (v_id, p_minutes, now(), v_until);

  perform public.notify(
    p_user_id,
    'Location shared with you',
    format('You can see %s''s location until %s.', public.display_name(public.owner_id()), public.fmt_ts(v_until))
      || coalesce(' ' || v_message, ''),
    v_id);
  perform public.audit('location.grant', v_id, jsonb_build_object('user', p_user_id, 'minutes', p_minutes));
  return v_id;
end $$;

-- Owner: stop sharing your location with someone now.
create function public.revoke_location_access(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  update public.location_requests
  set access_until = now(), revoked_at = now()
  where request_id = p_request_id and access_until > now();
  if not found then
    raise exception 'not_active' using detail = 'This access has already ended.';
  end if;
  perform public.audit('location.revoke', p_request_id);
end $$;

-- Owner: set the location you are sharing.
create function public.set_owner_location(
  p_label text,
  p_address text default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  if nullif(trim(p_label), '') is null then
    raise exception 'label_required' using detail = 'Give the place a name.';
  end if;
  if (p_latitude is null) <> (p_longitude is null) then
    raise exception 'invalid_coordinates' using detail = 'Give both latitude and longitude, or neither.';
  end if;
  insert into public.owner_location (id, label, address, latitude, longitude, note, updated_at)
  values (true, trim(p_label), nullif(trim(p_address), ''), p_latitude, p_longitude, nullif(trim(p_note), ''), now())
  on conflict (id) do update set
    label = excluded.label,
    address = excluded.address,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    note = excluded.note,
    updated_at = now();
  perform public.audit('location.set', null, jsonb_build_object('label', trim(p_label)));
end $$;

create function public.clear_owner_location() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  delete from public.owner_location where id;
  perform public.audit('location.clear');
end $$;

-- What the caller may see of your location right now.
create function public.get_owner_location() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_location public.owner_location;
  v_until timestamptz;
  v_location_json jsonb;
begin
  select * into v_location from public.owner_location where id;
  v_location_json := case when v_location.id is null then null else jsonb_build_object(
    'label', v_location.label,
    'address', v_location.address,
    'latitude', v_location.latitude,
    'longitude', v_location.longitude,
    'note', v_location.note,
    'updated_at', v_location.updated_at) end;

  if public.is_owner() then
    return jsonb_build_object('status', case when v_location_json is null then 'not_set' else 'ok' end,
                              'location', v_location_json);
  end if;
  if not public.has_feature('location') then
    return jsonb_build_object('status', 'not_allowed');
  end if;

  select max(lr.access_until) into v_until
  from public.location_requests lr
  join public.requests r on r.id = lr.request_id
  where r.requester_id = auth.uid()
    and r.status = 'approved'
    and lr.access_from <= now()
    and lr.access_until > now();

  if v_until is null then
    return jsonb_build_object(
      'status', 'no_access',
      'pending', exists (
        select 1 from public.requests r
        where r.requester_id = auth.uid() and r.kind = 'location' and r.status = 'pending'));
  end if;

  -- Log at most one view per member every 10 minutes.
  if not exists (
    select 1 from public.audit_log a
    where a.actor_id = auth.uid() and a.action = 'location.view'
      and a.created_at > now() - interval '10 minutes'
  ) then
    perform public.audit('location.view');
  end if;

  return jsonb_build_object(
    'status', case when v_location_json is null then 'not_set' else 'ok' end,
    'access_until', v_until,
    'location', v_location_json);
end $$;

-- -----------------------------------------------------------------------------
-- Items for rent
-- -----------------------------------------------------------------------------

create table public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text check (length(description) <= 2000),
  category text check (length(category) <= 60),
  quantity int not null default 1 check (quantity between 0 and 100000),
  -- Conditions members must agree to when applying.
  rules text check (length(rules) <= 2000),
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One photo per item, stored in the database (small JPEG).
create table public.item_photos (
  item_id uuid primary key references public.items (id) on delete cascade,
  mime_type text not null default 'image/jpeg' check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  data_base64 text not null check (length(data_base64) <= 1400000),
  updated_at timestamptz not null default now()
);

create table public.rental_requests (
  request_id uuid primary key references public.requests (id) on delete cascade,
  item_id uuid references public.items (id) on delete set null,
  item_name text not null,
  quantity int not null check (quantity between 1 and 100000),
  pickup_at timestamptz not null,
  return_at timestamptz not null,
  agreed_to_rules boolean not null default false,
  picked_up_at timestamptz,
  returned_at timestamptz,
  return_note text check (length(return_note) <= 2000),
  due_reminded_at timestamptz,
  overdue_notified_at timestamptz,
  check (return_at > pickup_at),
  check (returned_at is null or picked_up_at is not null)
);
create index rental_requests_item on public.rental_requests (item_id, pickup_at);

-- How many of an item are promised to approved rentals during a period.
create function public.item_reserved_quantity(
  p_item_id uuid,
  p_from timestamptz,
  p_until timestamptz,
  p_exclude_request_id uuid default null
) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(rr.quantity), 0)::int
  from public.rental_requests rr
  join public.requests r on r.id = rr.request_id
  where rr.item_id = p_item_id
    and r.status = 'approved'
    and rr.returned_at is null
    and r.id is distinct from p_exclude_request_id
    and tstzrange(
          rr.pickup_at,
          -- an item that is out and overdue stays reserved until it comes back
          case when rr.picked_up_at is not null then greatest(rr.return_at, now()) else rr.return_at end
        ) && tstzrange(p_from, p_until)
$$;

-- Members: how many can be borrowed for a period.
create function public.item_availability(p_item_id uuid, p_from timestamptz, p_until timestamptz)
returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  v_quantity int;
begin
  perform public.require_feature('rentals');
  if p_until <= p_from then
    raise exception 'invalid_time_range' using detail = 'The return time must be after pickup.';
  end if;
  select i.quantity into v_quantity from public.items i
  where i.id = p_item_id and (i.is_visible or public.is_owner());
  if not found then
    raise exception 'item_not_found' using detail = 'This item is not available.';
  end if;
  return greatest(v_quantity - public.item_reserved_quantity(p_item_id, p_from, p_until), 0);
end $$;

-- Shown in the catalog: how many are free right now (computed column).
create function public.available_now(p_item public.items) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(p_item.quantity - public.item_reserved_quantity(p_item.id, now(), now() + interval '1 minute'), 0)
$$;

create function public.submit_rental_request(
  p_item_id uuid,
  p_quantity int,
  p_pickup_at timestamptz,
  p_return_at timestamptz,
  p_purpose text,
  p_agreed_to_rules boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_item public.items;
  v_available int;
  v_id uuid;
begin
  perform public.require_feature('rentals');
  select * into v_item from public.items where id = p_item_id and is_visible;
  if not found then
    raise exception 'item_not_found' using detail = 'This item is not available.';
  end if;
  if p_pickup_at is null or p_return_at is null or p_return_at <= p_pickup_at then
    raise exception 'invalid_time_range' using detail = 'The return time must be after pickup.';
  end if;
  if p_pickup_at < now() - interval '1 hour' then
    raise exception 'starts_in_past' using detail = 'The pickup time has already passed.';
  end if;
  if p_pickup_at > now() + interval '1 year' or p_return_at - p_pickup_at > interval '365 days' then
    raise exception 'too_long' using detail = 'Rentals can be at most one year ahead and one year long.';
  end if;
  if nullif(trim(p_purpose), '') is null then
    raise exception 'purpose_required' using detail = 'Please say what you need it for.';
  end if;
  if length(p_purpose) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the purpose.';
  end if;
  if v_item.quantity < 1 then
    raise exception 'not_available' using detail = 'None of this item can be borrowed right now.';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_item.quantity then
    raise exception 'invalid_quantity'
      using detail = format('Choose between 1 and %s.', v_item.quantity);
  end if;
  if nullif(trim(v_item.rules), '') is not null and not coalesce(p_agreed_to_rules, false) then
    raise exception 'must_agree_to_rules' using detail = 'Please agree to the rental rules.';
  end if;
  v_available := v_item.quantity - public.item_reserved_quantity(p_item_id, p_pickup_at, p_return_at);
  if p_quantity > v_available then
    raise exception 'not_available'
      using detail = format('Only %s available for those dates.', greatest(v_available, 0));
  end if;

  insert into public.requests (kind, requester_id, purpose)
  values ('rental', auth.uid(), trim(p_purpose))
  returning id into v_id;
  insert into public.rental_requests
    (request_id, item_id, item_name, quantity, pickup_at, return_at, agreed_to_rules)
  values
    (v_id, v_item.id, v_item.name, p_quantity, p_pickup_at, p_return_at, coalesce(p_agreed_to_rules, false));

  perform public.notify_owner(
    'Rental application',
    format('%s · %s × %s · %s', public.display_name(auth.uid()), p_quantity, v_item.name,
           public.fmt_range(p_pickup_at, p_return_at)),
    v_id);
  return v_id;
end $$;

create function public.approve_rental_request(
  p_request_id uuid,
  p_message text default null,
  p_force boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_rental public.rental_requests;
  v_quantity int;
  v_available int;
  v_message text := nullif(trim(p_message), '');
begin
  perform public.require_owner();
  select * into v_request from public.requests where id = p_request_id and kind = 'rental' for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'not_pending' using detail = 'This request was already decided or cancelled.';
  end if;
  if length(v_message) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  select * into v_rental from public.rental_requests where request_id = p_request_id;
  if v_rental.return_at <= now() then
    raise exception 'window_in_past' using detail = 'The return date has already passed.';
  end if;
  if not coalesce(p_force, false) then
    select i.quantity into v_quantity from public.items i where i.id = v_rental.item_id;
    v_available := coalesce(v_quantity, 0)
      - public.item_reserved_quantity(v_rental.item_id, v_rental.pickup_at, v_rental.return_at, p_request_id);
    if v_rental.quantity > v_available then
      raise exception 'not_available'
        using detail = format('Only %s free for those dates.', greatest(v_available, 0));
    end if;
  end if;

  update public.requests
  set status = 'approved', response = v_message, decided_at = now(), updated_at = now()
  where id = p_request_id;

  perform public.notify(
    v_request.requester_id,
    'Rental approved',
    format('%s × %s · pick up %s, return by %s.', v_rental.quantity, v_rental.item_name,
           public.fmt_ts(v_rental.pickup_at), public.fmt_ts(v_rental.return_at))
      || coalesce(' ' || v_message, ''),
    p_request_id);
  perform public.audit('request.approve', p_request_id, jsonb_build_object('kind', 'rental'));
end $$;

create function public.mark_rental_picked_up(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  update public.rental_requests rr
  set picked_up_at = now()
  from public.requests r
  where rr.request_id = p_request_id and r.id = rr.request_id
    and r.status = 'approved' and rr.picked_up_at is null;
  if not found then
    raise exception 'invalid_state' using detail = 'Only approved rentals that are not picked up yet.';
  end if;
  perform public.audit('rental.picked_up', p_request_id);
end $$;

create function public.mark_rental_returned(p_request_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  if length(p_note) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the note.';
  end if;
  update public.rental_requests rr
  set picked_up_at = coalesce(rr.picked_up_at, now()),
      returned_at = now(),
      return_note = nullif(trim(p_note), '')
  from public.requests r
  where rr.request_id = p_request_id and r.id = rr.request_id
    and r.status = 'approved' and rr.returned_at is null;
  if not found then
    raise exception 'invalid_state' using detail = 'Only approved rentals that are not returned yet.';
  end if;
  perform public.audit('rental.returned', p_request_id);
end $$;

-- -----------------------------------------------------------------------------
-- Decisions shared by all request kinds
-- -----------------------------------------------------------------------------

create function public.reject_request(p_request_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_reason text := nullif(trim(p_reason), '');
begin
  perform public.require_owner();
  if v_reason is null then
    raise exception 'reason_required' using detail = 'Please give a reason.';
  end if;
  if length(v_reason) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the reason.';
  end if;
  select * into v_request from public.requests where id = p_request_id for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'not_pending' using detail = 'This request was already decided or cancelled.';
  end if;

  update public.requests
  set status = 'rejected', response = v_reason, decided_at = now(), updated_at = now()
  where id = p_request_id;

  perform public.notify(
    v_request.requester_id,
    case v_request.kind
      when 'room' then 'Room request declined'
      when 'location' then 'Location request declined'
      else 'Rental application declined' end,
    v_reason,
    p_request_id);
  perform public.audit('request.reject', p_request_id, jsonb_build_object('kind', v_request.kind));
end $$;

-- Members: withdraw a request, or end an approved one early.
create function public.cancel_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_ok boolean;
begin
  if not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  select * into v_request from public.requests
  where id = p_request_id and requester_id = auth.uid()
  for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;

  if v_request.status = 'pending' then
    v_ok := true;
  elsif v_request.status = 'approved' then
    v_ok := case v_request.kind
      when 'room' then exists (
        select 1 from public.room_requests rr where rr.request_id = p_request_id and rr.unlock_until > now())
      when 'rental' then exists (
        select 1 from public.rental_requests rr where rr.request_id = p_request_id and rr.picked_up_at is null)
      else exists (
        select 1 from public.location_requests lr where lr.request_id = p_request_id and lr.access_until > now())
    end;
  else
    v_ok := false;
  end if;
  if not v_ok then
    raise exception 'cannot_cancel' using detail = 'This request can no longer be cancelled.';
  end if;

  update public.requests
  set status = 'cancelled', cancelled_at = now(), updated_at = now()
  where id = p_request_id;
  if v_request.kind = 'location' then
    update public.location_requests set access_until = least(access_until, now())
    where request_id = p_request_id and access_until is not null;
  end if;

  if v_request.status = 'approved' then
    perform public.notify_owner(
      'Approved request cancelled',
      format('%s cancelled their approved %s request.', public.display_name(auth.uid()), v_request.kind),
      p_request_id);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Shared files (stored in the database, no separate file host)
-- -----------------------------------------------------------------------------

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.folders (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120 and name !~ '[/\\]'),
  created_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create unique index folders_unique_name
  on public.folders (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table public.files (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.folders (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  mime_type text not null check (length(mime_type) between 1 and 200),
  -- 25 MiB per file keeps the free database (500 MB) comfortable.
  size_bytes bigint not null check (size_bytes between 1 and 26214400),
  chunk_count int not null check (chunk_count between 1 and 400),
  is_complete boolean not null default false,
  created_at timestamptz not null default now()
);
create index files_folder on public.files (folder_id);

create table public.file_chunks (
  file_id uuid not null references public.files (id) on delete cascade,
  idx int not null check (idx >= 0),
  data bytea not null,
  primary key (file_id, idx)
);

-- Who may see what: a file, or a folder with everything inside it.
create table public.file_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete cascade,
  file_id uuid references public.files (id) on delete cascade,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check ((folder_id is null) <> (file_id is null))
);
create unique index file_grants_unique on public.file_grants (user_id, coalesce(folder_id, file_id));

create table public.file_views (
  id bigint generated always as identity primary key,
  file_id uuid not null references public.files (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now()
);
create index file_views_file on public.file_views (file_id, viewed_at desc);

-- The folder itself and all folders above it.
create function public.folder_and_ancestors(p_folder_id uuid) returns table (id uuid)
language sql stable security definer set search_path = '' as $$
  with recursive chain (id, parent_id, depth) as (
    select f.id, f.parent_id, 0 from public.folders f where f.id = p_folder_id
    union all
    select f.id, f.parent_id, c.depth + 1
    from public.folders f join chain c on f.id = c.parent_id
    where c.depth < 64
  )
  select chain.id from chain
$$;

create function public.can_access_folder(p_folder_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner() or (
    public.has_feature('files') and exists (
      select 1 from public.file_grants g
      where g.user_id = auth.uid()
        and (g.expires_at is null or g.expires_at > now())
        and g.folder_id in (select a.id from public.folder_and_ancestors(p_folder_id) a)
    )
  )
$$;

create function public.can_access_file(p_file_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner() or (
    public.has_feature('files') and exists (
      select 1
      from public.files f
      join public.file_grants g
        on g.user_id = auth.uid() and (g.expires_at is null or g.expires_at > now())
      where f.id = p_file_id
        and f.is_complete
        and (g.file_id = f.id
             or (f.folder_id is not null
                 and g.folder_id in (select a.id from public.folder_and_ancestors(f.folder_id) a)))
    )
  )
$$;

create function public.create_folder(p_name text, p_parent_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.require_owner();
  if nullif(trim(p_name), '') is null or length(trim(p_name)) > 120 or p_name ~ '[/\\]' then
    raise exception 'invalid_name' using detail = 'Folder names are 1-120 characters, without / or \.';
  end if;
  if p_parent_id is not null and not exists (select 1 from public.folders where id = p_parent_id) then
    raise exception 'folder_not_found' using detail = 'The parent folder does not exist.';
  end if;
  begin
    insert into public.folders (parent_id, name) values (p_parent_id, trim(p_name)) returning id into v_id;
  exception when unique_violation then
    raise exception 'name_taken' using detail = 'A folder with this name already exists here.';
  end;
  return v_id;
end $$;

-- Upload step 1: describe the file. The app then sends chunks of up to 512 KiB.
create function public.create_file(
  p_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_chunk_count int,
  p_folder_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.require_owner();
  if nullif(trim(p_name), '') is null or length(trim(p_name)) > 200 then
    raise exception 'invalid_name' using detail = 'File names are 1-200 characters.';
  end if;
  if p_size_bytes is null or p_size_bytes < 1 or p_size_bytes > 26214400 then
    raise exception 'file_too_large' using detail = 'Files can be up to 25 MB.';
  end if;
  if p_chunk_count is null or p_chunk_count < ceil(p_size_bytes / 524288.0) or p_chunk_count > 400 then
    raise exception 'invalid_chunks' using detail = 'The upload was split incorrectly.';
  end if;
  if p_folder_id is not null and not exists (select 1 from public.folders where id = p_folder_id) then
    raise exception 'folder_not_found' using detail = 'This folder does not exist.';
  end if;
  insert into public.files (folder_id, name, mime_type, size_bytes, chunk_count)
  values (p_folder_id, trim(p_name), coalesce(nullif(trim(p_mime_type), ''), 'application/octet-stream'),
          p_size_bytes, p_chunk_count)
  returning id into v_id;
  return v_id;
end $$;

-- Upload step 2 (repeat): store one chunk, sent as base64.
create function public.put_file_chunk(p_file_id uuid, p_idx int, p_data_base64 text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_file public.files;
  v_bytes bytea;
begin
  perform public.require_owner();
  select * into v_file from public.files where id = p_file_id;
  if not found then
    raise exception 'file_not_found' using detail = 'This file does not exist.';
  end if;
  if v_file.is_complete then
    raise exception 'already_complete' using detail = 'This file has already been uploaded.';
  end if;
  if p_idx is null or p_idx < 0 or p_idx >= v_file.chunk_count then
    raise exception 'invalid_chunks' using detail = 'Unexpected part of the file.';
  end if;
  begin
    v_bytes := decode(p_data_base64, 'base64');
  exception when others then
    raise exception 'invalid_chunks' using detail = 'The file data was damaged in transfer.';
  end;
  if v_bytes is null or length(v_bytes) < 1 or length(v_bytes) > 524288 then
    raise exception 'invalid_chunks' using detail = 'Each part can be up to 512 KB.';
  end if;
  insert into public.file_chunks (file_id, idx, data) values (p_file_id, p_idx, v_bytes)
  on conflict (file_id, idx) do update set data = excluded.data;
end $$;

-- Upload step 3: check every chunk arrived and publish the file.
create function public.finish_file(p_file_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_file public.files;
  v_count int;
  v_bytes bigint;
begin
  perform public.require_owner();
  select * into v_file from public.files where id = p_file_id for update;
  if not found then
    raise exception 'file_not_found' using detail = 'This file does not exist.';
  end if;
  select count(*), coalesce(sum(length(c.data)), 0) into v_count, v_bytes
  from public.file_chunks c where c.file_id = p_file_id;
  if v_count <> v_file.chunk_count or v_bytes <> v_file.size_bytes then
    raise exception 'upload_incomplete'
      using detail = format('Received %s of %s parts (%s of %s bytes).', v_count, v_file.chunk_count, v_bytes, v_file.size_bytes);
  end if;
  update public.files set is_complete = true where id = p_file_id;
  perform public.audit('file.upload', p_file_id, jsonb_build_object('name', v_file.name, 'bytes', v_file.size_bytes));
end $$;

-- Download: one chunk at a time, as base64.
create function public.read_file_chunk(p_file_id uuid, p_idx int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_data bytea;
begin
  if not public.can_access_file(p_file_id) then
    raise exception 'not_allowed' using detail = 'This file is not shared with you.';
  end if;
  select c.data into v_data from public.file_chunks c where c.file_id = p_file_id and c.idx = p_idx;
  if v_data is null then
    raise exception 'file_not_found' using detail = 'This part of the file is missing.';
  end if;
  if p_idx = 0 and not public.is_owner() then
    insert into public.file_views (file_id, user_id) values (p_file_id, auth.uid());
  end if;
  return translate(encode(v_data, 'base64'), E'\n', '');
end $$;

-- Owner: share a file or a folder with members, optionally until a date.
create function public.share_with(
  p_user_ids uuid[],
  p_folder_id uuid default null,
  p_file_id uuid default null,
  p_expires_at timestamptz default null
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_missing text;
  v_user uuid;
  v_count int := 0;
begin
  perform public.require_owner();
  if (p_folder_id is null) = (p_file_id is null) then
    raise exception 'invalid_target' using detail = 'Share either one file or one folder.';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'invalid_expiry' using detail = 'The end date must be in the future.';
  end if;
  if p_folder_id is not null then
    select f.name into v_name from public.folders f where f.id = p_folder_id;
  else
    select f.name into v_name from public.files f where f.id = p_file_id and f.is_complete;
  end if;
  if v_name is null then
    raise exception 'not_found' using detail = 'This file or folder does not exist.';
  end if;
  if coalesce(cardinality(p_user_ids), 0) = 0 then
    raise exception 'no_members' using detail = 'Choose at least one member.';
  end if;

  select string_agg(coalesce(p.display_name, u::text), ', ') into v_missing
  from unnest(p_user_ids) u
  left join public.profiles p on p.id = u
  where p.id is null or p.role <> 'member' or not p.is_active or not ('files' = any (p.features));
  if v_missing is not null then
    raise exception 'member_lacks_feature'
      using detail = 'Turn on Files for: ' || v_missing;
  end if;

  foreach v_user in array (select array_agg(distinct x) from unnest(p_user_ids) x) loop
    delete from public.file_grants g
    where g.user_id = v_user and (g.folder_id = p_folder_id or g.file_id = p_file_id);
    insert into public.file_grants (user_id, folder_id, file_id, expires_at)
    values (v_user, p_folder_id, p_file_id, p_expires_at);
    perform public.notify(
      v_user,
      'Shared with you',
      case when p_folder_id is not null then 'Folder: ' else 'File: ' end || v_name
        || coalesce(' (until ' || public.fmt_ts(p_expires_at) || ')', ''));
    v_count := v_count + 1;
  end loop;
  perform public.audit('file.share', coalesce(p_folder_id, p_file_id),
    jsonb_build_object('users', to_jsonb(p_user_ids), 'expires_at', p_expires_at));
  return v_count;
end $$;

create function public.revoke_file_grant(p_grant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  delete from public.file_grants where id = p_grant_id;
  if not found then
    raise exception 'not_found' using detail = 'This share does not exist.';
  end if;
  perform public.audit('file.unshare', p_grant_id);
end $$;

-- Owner: how much of the free database is used.
create function public.storage_usage() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  return jsonb_build_object(
    'database_bytes', pg_catalog.pg_database_size(current_database()),
    'file_bytes', (select coalesce(sum(size_bytes), 0) from public.files where is_complete),
    'file_count', (select count(*) from public.files where is_complete),
    'photo_bytes', (select coalesce(sum(length(data_base64)), 0) from public.item_photos));
end $$;

-- -----------------------------------------------------------------------------
-- Notifications: mark as read
-- -----------------------------------------------------------------------------

create function public.mark_notifications_read(p_ids uuid[] default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  update public.notifications
  set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
end $$;

-- -----------------------------------------------------------------------------
-- Reminders (run every 15 minutes when pg_cron is available)
-- -----------------------------------------------------------------------------

create function public.run_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
begin
  -- Room visits starting within the hour.
  for v_row in
    update public.room_requests rr set reminded_at = now()
    from public.requests r
    where r.id = rr.request_id and r.status = 'approved' and rr.reminded_at is null
      and rr.unlock_from > now() and rr.unlock_from <= now() + interval '1 hour'
    returning r.id, r.requester_id, rr.room_name, rr.unlock_from, rr.unlock_until
  loop
    perform public.notify(v_row.requester_id, 'Room visit soon',
      format('%s is unlocked %s.', v_row.room_name, public.fmt_range(v_row.unlock_from, v_row.unlock_until)), v_row.id);
  end loop;

  -- Rentals due back within a day.
  for v_row in
    update public.rental_requests rr set due_reminded_at = now()
    from public.requests r
    where r.id = rr.request_id and r.status = 'approved' and rr.due_reminded_at is null
      and rr.picked_up_at is not null and rr.returned_at is null
      and rr.return_at > now() and rr.return_at <= now() + interval '1 day'
    returning r.id, r.requester_id, rr.item_name, rr.quantity, rr.return_at
  loop
    perform public.notify(v_row.requester_id, 'Return due soon',
      format('Please return %s × %s by %s.', v_row.quantity, v_row.item_name, public.fmt_ts(v_row.return_at)), v_row.id);
  end loop;

  -- Overdue rentals: tell the member and you once.
  for v_row in
    update public.rental_requests rr set overdue_notified_at = now()
    from public.requests r
    where r.id = rr.request_id and r.status = 'approved' and rr.overdue_notified_at is null
      and rr.picked_up_at is not null and rr.returned_at is null and rr.return_at <= now()
    returning r.id, r.requester_id, rr.item_name, rr.quantity, rr.return_at
  loop
    perform public.notify(v_row.requester_id, 'Rental overdue',
      format('%s × %s was due %s. Please return it.', v_row.quantity, v_row.item_name, public.fmt_ts(v_row.return_at)), v_row.id);
    perform public.notify_owner('Rental overdue',
      format('%s has %s × %s, due %s.', public.display_name(v_row.requester_id), v_row.quantity,
             v_row.item_name, public.fmt_ts(v_row.return_at)), v_row.id);
  end loop;
end $$;

-- =============================================================================
-- Row level security
-- =============================================================================

alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.device_sessions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;
alter table public.requests enable row level security;
alter table public.rooms enable row level security;
alter table public.room_requests enable row level security;
alter table public.owner_location enable row level security;
alter table public.saved_places enable row level security;
alter table public.location_requests enable row level security;
alter table public.items enable row level security;
alter table public.item_photos enable row level security;
alter table public.rental_requests enable row level security;
alter table public.folders enable row level security;
alter table public.files enable row level security;
alter table public.file_chunks enable row level security;
alter table public.file_grants enable row level security;
alter table public.file_views enable row level security;

-- Settings: readable by signed-in accounts.
create policy "settings: read" on public.app_settings
  for select to authenticated using ((select public.is_active_user()));

-- Profiles: you see everyone; members see themselves.
create policy "profiles: read" on public.profiles
  for select to authenticated
  using ((select public.is_owner()) or (id = auth.uid() and (select public.is_active_user())));

create policy "devices: read" on public.device_sessions
  for select to authenticated
  using ((select public.is_owner()) or (user_id = auth.uid() and (select public.is_active_user())));

create policy "notifications: read own" on public.notifications
  for select to authenticated
  using (user_id = auth.uid() and (select public.is_active_user()));

create policy "audit: owner reads" on public.audit_log
  for select to authenticated using ((select public.is_owner()));

-- Requests: you see all; members see their own.
create policy "requests: read" on public.requests
  for select to authenticated
  using ((select public.is_owner()) or (requester_id = auth.uid() and (select public.is_active_user())));

create policy "room requests: read" on public.room_requests
  for select to authenticated
  using ((select public.is_owner()) or (
    (select public.is_active_user())
    and exists (select 1 from public.requests r where r.id = request_id and r.requester_id = auth.uid())));

create policy "location requests: read" on public.location_requests
  for select to authenticated
  using ((select public.is_owner()) or (
    (select public.is_active_user())
    and exists (select 1 from public.requests r where r.id = request_id and r.requester_id = auth.uid())));

create policy "rental requests: read" on public.rental_requests
  for select to authenticated
  using ((select public.is_owner()) or (
    (select public.is_active_user())
    and exists (select 1 from public.requests r where r.id = request_id and r.requester_id = auth.uid())));

-- Rooms: everyone signed in can read; only you change them.
create policy "rooms: read" on public.rooms
  for select to authenticated using ((select public.is_active_user()));
create policy "rooms: owner inserts" on public.rooms
  for insert to authenticated with check ((select public.is_owner()));
create policy "rooms: owner updates" on public.rooms
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "rooms: owner deletes" on public.rooms
  for delete to authenticated using ((select public.is_owner()));

-- Location data: only you read it directly (members use get_owner_location()).
create policy "owner location: owner reads" on public.owner_location
  for select to authenticated using ((select public.is_owner()));
create policy "saved places: owner reads" on public.saved_places
  for select to authenticated using ((select public.is_owner()));
create policy "saved places: owner inserts" on public.saved_places
  for insert to authenticated with check ((select public.is_owner()));
create policy "saved places: owner updates" on public.saved_places
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "saved places: owner deletes" on public.saved_places
  for delete to authenticated using ((select public.is_owner()));

-- Items: members with Rentals see visible items; only you change them.
create policy "items: read" on public.items
  for select to authenticated
  using ((select public.is_owner()) or (is_visible and (select public.has_feature('rentals'))));
create policy "items: owner inserts" on public.items
  for insert to authenticated with check ((select public.is_owner()));
create policy "items: owner updates" on public.items
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "items: owner deletes" on public.items
  for delete to authenticated using ((select public.is_owner()));

create policy "item photos: read" on public.item_photos
  for select to authenticated
  using ((select public.is_owner()) or ((select public.has_feature('rentals')) and exists (
    select 1 from public.items i where i.id = item_id and i.is_visible)));
create policy "item photos: owner inserts" on public.item_photos
  for insert to authenticated with check ((select public.is_owner()));
create policy "item photos: owner updates" on public.item_photos
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "item photos: owner deletes" on public.item_photos
  for delete to authenticated using ((select public.is_owner()));

-- Files: members see only what is shared with them.
create policy "folders: read" on public.folders
  for select to authenticated using (public.can_access_folder(id));
create policy "folders: owner updates" on public.folders
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "folders: owner deletes" on public.folders
  for delete to authenticated using ((select public.is_owner()));

create policy "files: read" on public.files
  for select to authenticated using (public.can_access_file(id));
create policy "files: owner updates" on public.files
  for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()));
create policy "files: owner deletes" on public.files
  for delete to authenticated using ((select public.is_owner()));

create policy "file grants: read" on public.file_grants
  for select to authenticated
  using ((select public.is_owner()) or (
    user_id = auth.uid() and (select public.has_feature('files'))
    and (expires_at is null or expires_at > now())));

create policy "file views: owner reads" on public.file_views
  for select to authenticated using ((select public.is_owner()));

-- file_chunks has no policies: it is only reachable through read_file_chunk().

-- =============================================================================
-- Privileges
-- =============================================================================

-- Nothing for anonymous visitors.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Signed-in accounts read through the policies above and write through functions.
revoke all on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;
revoke select on public.file_chunks from authenticated;
grant insert, update, delete on public.rooms, public.saved_places, public.items, public.item_photos
  to authenticated;
grant update (name) on public.folders to authenticated;
grant delete on public.folders to authenticated;
grant update (name) on public.files to authenticated;
grant delete on public.files to authenticated;

-- Functions: callable when signed in, never anonymously.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public revoke execute on functions from public, anon;

-- Internal helpers are not part of the API.
revoke execute on function
  public.notify(uuid, text, text, uuid),
  public.notify_owner(text, text, uuid),
  public.audit(text, uuid, jsonb),
  public.handle_new_auth_user(),
  public.run_reminders(),
  public.item_reserved_quantity(uuid, timestamptz, timestamptz, uuid),
  public.folder_and_ancestors(uuid),
  public.display_name(uuid),
  public.owner_id()
from authenticated;

-- =============================================================================
-- Live updates for the app (notifications and the owner's inbox)
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications, public.requests;
  end if;
end $$;

-- =============================================================================
-- Reminders every 15 minutes (skipped if pg_cron is not available)
-- =============================================================================

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('pizzicato-reminders', '*/15 * * * *', 'select public.run_reminders()');
exception when others then
  raise notice 'pg_cron is not available, so reminders are off: %', sqlerrm;
end $$;
