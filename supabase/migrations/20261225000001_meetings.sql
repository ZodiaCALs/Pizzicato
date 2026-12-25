-- =============================================================================
-- Meetings: members book a time with you
--
-- You say when you have time, on your clock. Members choose a free time on
-- theirs. You approve, choose another time or decline, as with rooms.
--
-- Time zones
--   * A meeting is stored as a moment, so both sides always mean the same one.
--   * Your weekly hours are clock times in one time zone. They become moments
--     day by day, so 9 o'clock stays 9 o'clock when daylight saving starts or ends.
--   * Every account has the time zone its phone last reported, so you see what a
--     meeting means for the member.
--   * Members see the time zone of your hours, never the one your phone is in:
--     that would tell them when you travel.
--   * Notification texts only mark their times. The phone that shows a text writes
--     them on its own clock, wherever it is by then.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Accounts: everyone's time zone from their phone, new functions for the owner
-- -----------------------------------------------------------------------------

alter table public.profiles add column timezone text;

update public.profiles
set timezone = (select s.timezone from public.app_settings s where s.id),
    features = enum_range(null::public.app_feature)
where role = 'owner';

-- It held your time zone and nothing else, and every member could read it.
drop table public.app_settings;

create or replace function public.handle_new_auth_user() returns trigger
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
    case when v_first then enum_range(null::public.app_feature) else '{}'::public.app_feature[] end
  );
  return new;
end $$;

create or replace function public.register_device(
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

  -- The list of time zones is slow to read, so only when the phone has moved.
  if p_timezone is distinct from v_profile.timezone
     and exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    update public.profiles set timezone = p_timezone where id = v_uid;
  end if;

  return public.profile_json(v_profile);
end $$;

-- -----------------------------------------------------------------------------
-- Your meeting hours
-- -----------------------------------------------------------------------------

create table public.meeting_settings (
  id boolean primary key default true check (id),
  -- [{ "weekdays": [1, 2, 3, 4, 5], "starts": "09:00", "ends": "17:00" }], 1 is Monday.
  -- An end that is not after the start is on the next day.
  hours jsonb not null default '[]'::jsonb check (jsonb_typeof(hours) = 'array'),
  -- [{ "first": "2026-12-24", "last": "2027-01-03" }]: no meetings on these days.
  days_off jsonb not null default '[]'::jsonb check (jsonb_typeof(days_off) = 'array'),
  -- Where the hours count. It stays the same when you travel, until you change it.
  timezone text,
  max_minutes int not null default 60 check (max_minutes between 15 and 480),
  -- How long before a meeting members must ask for it.
  notice_minutes int not null default 120 check (notice_minutes between 0 and 20160),
  updated_at timestamptz not null default now()
);
insert into public.meeting_settings (id) values (true);

-- Your clock, as members know it. None before you have set your hours.
create function public.meeting_zone() returns text
language sql stable security definer set search_path = '' as $$
  select s.timezone from public.meeting_settings s where s.id
$$;

create function public.save_meeting_settings(
  p_hours jsonb,
  p_days_off jsonb,
  p_timezone text,
  p_max_minutes int,
  p_notice_minutes int
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hours jsonb;
  v_days_off jsonb;
  v_ok boolean;
begin
  perform public.require_owner();
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'invalid_timezone' using detail = 'This time zone is not known.';
  end if;
  if p_max_minutes is null or p_max_minutes not between 15 and 480 then
    raise exception 'invalid_duration' using detail = 'Meetings can last between 15 minutes and 8 hours.';
  end if;
  if p_notice_minutes is null or p_notice_minutes not between 0 and 20160 then
    raise exception 'invalid_notice' using detail = 'Members can be asked to book at most two weeks before.';
  end if;

  begin
    select
      coalesce(jsonb_agg(jsonb_build_object(
        'weekdays', (select jsonb_agg(distinct d order by d) from unnest(h.weekdays) as d),
        'starts', to_char(h.starts, 'HH24:MI'),
        'ends', case when h.ends = '24:00' then '00:00' else to_char(h.ends, 'HH24:MI') end)
        order by list.n), '[]'),
      coalesce(bool_and(coalesce(
        cardinality(h.weekdays) > 0 and h.weekdays <@ '{1,2,3,4,5,6,7}' and h.starts < '24:00' and h.ends is not null,
        false)), true) and count(*) <= 20
    into v_hours, v_ok
    from jsonb_array_elements(p_hours) with ordinality as list (block, n)
    cross join lateral jsonb_to_record(list.block) as h (weekdays int[], starts time, ends time);
  exception when data_exception then
    v_ok := false;
  end;
  if not v_ok then
    raise exception 'invalid_hours' using detail = 'Give each part of your hours its days, a start and an end.';
  end if;

  begin
    select
      -- Days that are over are left out.
      coalesce(jsonb_agg(jsonb_build_object('first', o.first, 'last', o.last) order by o.first, o.last)
        filter (where o.last >= (now() at time zone p_timezone)::date), '[]'),
      coalesce(bool_and(coalesce(o.last >= o.first, false)), true) and count(*) <= 100
    into v_days_off, v_ok
    from jsonb_to_recordset(p_days_off) as o (first date, last date);
  exception when data_exception then
    v_ok := false;
  end;
  if not v_ok then
    raise exception 'invalid_days_off' using detail = 'The last day off must not be before the first.';
  end if;

  update public.meeting_settings
  set hours = v_hours, days_off = v_days_off, timezone = p_timezone,
      max_minutes = p_max_minutes, notice_minutes = p_notice_minutes, updated_at = now()
  where id;
  perform public.audit('meetings.hours', null, jsonb_build_object('timezone', p_timezone));
end $$;

-- Owner: how far the clocks of members who may book are ahead of a time zone
-- (behind if negative), to see what your hours mean for them.
create function public.member_clocks(p_timezone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_owner();
  return (
    select coalesce(jsonb_agg(to_jsonb(z) order by z.minutes, z.timezone), '[]')
    from (
      select p.timezone, jsonb_agg(p.display_name order by p.display_name) as names,
             (extract(epoch from (now() at time zone p.timezone) - (now() at time zone p_timezone)) / 60)::int as minutes
      from public.profiles p
      where p.role = 'member' and p.is_active and 'meetings' = any (p.features) and p.timezone is not null
      group by p.timezone
    ) as z
    where z.minutes <> 0);
end $$;

-- -----------------------------------------------------------------------------
-- Times in notification texts
-- -----------------------------------------------------------------------------

-- What a clock shows at a moment: "2026-12-25T23:30".
create function public.on_clock(p_ts timestamptz, p_timezone text) returns text
language sql stable strict set search_path = '' as $$
  select to_char(p_ts at time zone p_timezone, 'YYYY-MM-DD"T"HH24:MI')
$$;

-- These only mark a time in a text: {time 1798209000 1798210800 2026-12-25T09:30}.
-- fillTimes() in the app writes it on the phone's clock. The last part is the clock of
-- your hours: a phone that shows another time then says which clock it is on.
create or replace function public.fmt_ts(p_ts timestamptz) returns text
language sql stable strict set search_path = '' as $$
  select format('{time %s}', concat_ws(' ',
    floor(extract(epoch from p_ts)), public.on_clock(p_ts, public.meeting_zone())))
$$;

create or replace function public.fmt_range(p_from timestamptz, p_until timestamptz) returns text
language sql stable strict set search_path = '' as $$
  select format('{time %s}', concat_ws(' ',
    floor(extract(epoch from p_from)), floor(extract(epoch from p_until)), public.on_clock(p_from, public.meeting_zone())))
$$;

-- The same with the clock in another place, which the text then gives as well.
create function public.fmt_range(p_from timestamptz, p_until timestamptz, p_timezone text) returns text
language sql stable strict set search_path = '' as $$
  select format('{time %s %s %s %s}',
    floor(extract(epoch from p_from)), floor(extract(epoch from p_until)), public.on_clock(p_from, p_timezone), p_timezone)
$$;

drop function public.local_ts(timestamptz);

-- -----------------------------------------------------------------------------
-- Meetings
-- -----------------------------------------------------------------------------

create table public.meeting_requests (
  request_id uuid primary key references public.requests (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  meet_by text not null check (meet_by in ('in_person', 'phone', 'video')),
  -- From the member: a place, a phone number or a link.
  details text check (length(details) <= 500),
  -- What the member asked for, when you chose another time.
  asked_for timestamptz,
  reminded_at timestamptz,
  check (ends_at > starts_at)
);
create index meeting_requests_time on public.meeting_requests (starts_at);

-- A meeting on the other person's clock, as no phone can be trusted to know the
-- clocks of the whole world. Members see yours, you see theirs (computed column).
create function public.there(p_meeting public.meeting_requests) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', public.display_name(o.user_id),
    'timezone', o.timezone,
    'starts_at', public.on_clock(p_meeting.starts_at, o.timezone),
    'ends_at', public.on_clock(p_meeting.ends_at, o.timezone))
  from (
    select
      case when me.owner then r.requester_id else public.owner_id() end as user_id,
      case when me.owner
        -- Until the member's phone has said where it is, it counts as being where you are.
        then coalesce(p.timezone, (select mine.timezone from public.profiles mine where mine.id = auth.uid()), 'UTC')
        else public.meeting_zone() end as timezone
    from public.requests r
    join public.profiles p on p.id = r.requester_id
    cross join (select public.is_owner() as owner, public.is_active_user() as active) as me
    where r.id = p_meeting.request_id and (me.owner or (me.active and r.requester_id = auth.uid()))
  ) as o
$$;

-- When a meeting of this length could start: within your hours, not on a day
-- off, early enough for you to answer, and not when another meeting is asked
-- for or approved. Every half hour from the start of your hours, or every
-- quarter for the shortest meetings.
create function public.free_meeting_starts(p_minutes int, p_from timestamptz, p_until timestamptz)
returns setof timestamptz
language sql stable security definer set search_path = '' as $$
  with settings as (
    select s.*, (p_from at time zone s.timezone)::date as first_day, (p_until at time zone s.timezone)::date as last_day
    from public.meeting_settings s where s.id and s.timezone is not null
  ),
  windows as (
    select (d.day + h.starts) at time zone s.timezone as opens,
           (d.day + (h.ends <= h.starts)::int + h.ends) at time zone s.timezone as closes
    from settings s
    cross join lateral jsonb_to_recordset(s.hours) as h (weekdays int[], starts time, ends time)
    -- From the day before to the day after, as hours and meetings can go on past midnight.
    cross join lateral (select s.first_day - 1 + n as day from generate_series(0, s.last_day - s.first_day + 2) as n) as d
    where extract(isodow from d.day)::int = any (h.weekdays)
  ),
  open as (
    select coalesce(range_agg(tstzrange(w.opens, w.closes)), '{}') - coalesce((
      select range_agg(tstzrange(
        o.first::timestamp at time zone s.timezone,
        (o.last + 1)::timestamp at time zone s.timezone))
      from settings s cross join lateral jsonb_to_recordset(s.days_off) as o (first date, last date)
    ), '{}') as hours
    -- An hour that daylight saving skips has no length.
    from windows w where w.closes > w.opens
  ),
  taken as (
    select coalesce(range_agg(tstzrange(m.starts_at, m.ends_at)), '{}') as meetings
    from public.meeting_requests m
    join public.requests r on r.id = m.request_id
    where r.status in ('pending', 'approved') and m.ends_at > p_from
  )
  select distinct t.starts
  from settings s
  cross join windows w
  cross join open
  cross join taken
  cross join lateral generate_series(w.opens, w.closes, make_interval(mins => case when p_minutes > 15 then 30 else 15 end)) as t (starts)
  cross join lateral tstzrange(t.starts, t.starts + make_interval(mins => p_minutes)) as meeting
  where t.starts >= p_from and t.starts < p_until
    and t.starts > now() + make_interval(mins => s.notice_minutes)
    and meeting <@ open.hours
    and not meeting && taken.meetings
  order by t.starts
$$;

-- Members: the free times of the next 60 days, on both clocks.
create function public.meeting_times(p_minutes int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text := public.meeting_zone();
  v_max int := (select s.max_minutes from public.meeting_settings s where s.id);
  v_minutes int := least(greatest(coalesce(p_minutes, 30), 15), v_max);
begin
  perform public.require_feature('meetings');
  return jsonb_build_object(
    'owner_name', public.display_name(public.owner_id()),
    'timezone', v_zone,
    'max_minutes', v_max,
    'minutes', v_minutes,
    'has_hours', exists (select 1 from public.meeting_settings s where s.id and s.hours <> '[]'),
    'times', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'starts_at', to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'there', to_char(t at time zone v_zone, 'YYYY-MM-DD"T"HH24:MI')) order by t), '[]')
      from public.free_meeting_starts(v_minutes, now(), now() + interval '60 days') as t));
end $$;

create function public.meet_by_text(p_meet_by text) returns text
language sql immutable set search_path = '' as $$
  select case p_meet_by when 'in_person' then 'in person' when 'phone' then 'phone call' else 'video call' end
$$;

create function public.submit_meeting_request(
  p_starts_at timestamptz,
  p_minutes int,
  p_purpose text,
  p_meet_by text,
  p_details text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_max int := (select s.max_minutes from public.meeting_settings s where s.id);
  v_zone text := (select p.timezone from public.profiles p where p.id = auth.uid());
  v_ends_at timestamptz := p_starts_at + make_interval(mins => p_minutes);
  v_id uuid;
begin
  perform public.require_feature('meetings');
  if p_minutes is null or p_minutes not between 15 and v_max then
    raise exception 'invalid_duration'
      using detail = format('Meetings can last between 15 min and %s.', public.fmt_minutes(v_max));
  end if;
  if p_meet_by is null or p_meet_by not in ('in_person', 'phone', 'video') then
    raise exception 'invalid_meet_by' using detail = 'Choose how you want to meet.';
  end if;
  if nullif(trim(p_purpose), '') is null then
    raise exception 'purpose_required' using detail = 'Please say what the meeting is about.';
  end if;
  if length(p_purpose) > 2000 or length(p_details) > 500 then
    raise exception 'text_too_long' using detail = 'Please shorten the text.';
  end if;

  -- One at a time, so two members cannot get the same time.
  perform pg_advisory_xact_lock(hashtext('pizzicato.meetings'));
  if (select count(*) from public.requests r
      where r.requester_id = auth.uid() and r.kind = 'meeting' and r.status = 'pending') >= 5 then
    raise exception 'too_many_waiting'
      using detail = 'You already have 5 meetings waiting for an answer.';
  end if;
  if p_starts_at is null or p_starts_at > now() + interval '60 days' or not exists (
    select 1 from public.free_meeting_starts(p_minutes, p_starts_at, p_starts_at + interval '1 second') as t
    where t = p_starts_at
  ) then
    raise exception 'time_not_free' using detail = 'This time is no longer free. Please choose another one.';
  end if;

  insert into public.requests (kind, requester_id, purpose)
  values ('meeting', auth.uid(), trim(p_purpose))
  returning id into v_id;
  insert into public.meeting_requests (request_id, starts_at, ends_at, meet_by, details)
  values (v_id, p_starts_at, v_ends_at, p_meet_by, nullif(trim(p_details), ''));

  perform public.notify_owner(
    'Meeting request',
    format('%s · %s · %s', public.display_name(auth.uid()),
           coalesce(public.fmt_range(p_starts_at, v_ends_at, v_zone), public.fmt_range(p_starts_at, v_ends_at)),
           public.meet_by_text(p_meet_by)),
    v_id);
  return v_id;
end $$;

-- Owner: what another time would mean, before you choose it: the member's clock,
-- and the approved meetings it overlaps.
create function public.meeting_check(p_request_id uuid, p_starts_at timestamptz, p_minutes int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_meeting public.meeting_requests;
begin
  perform public.require_owner();
  select * into v_meeting from public.meeting_requests where request_id = p_request_id;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  v_meeting.starts_at := p_starts_at;
  v_meeting.ends_at := p_starts_at + make_interval(mins => p_minutes);
  return jsonb_build_object(
    'there', public.there(v_meeting),
    'overlaps', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', public.display_name(r.requester_id), 'starts_at', m.starts_at, 'ends_at', m.ends_at) order by m.starts_at), '[]')
      from public.meeting_requests m
      join public.requests r on r.id = m.request_id
      where r.status = 'approved' and r.id <> p_request_id
        and m.starts_at < v_meeting.ends_at and m.ends_at > v_meeting.starts_at));
end $$;

-- Owner: approve a meeting, at the time asked for or at another one. An approved
-- meeting can be moved in the same way.
create function public.approve_meeting_request(
  p_request_id uuid,
  p_starts_at timestamptz default null,
  p_minutes int default null,
  p_message text default null,
  p_force boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_meeting public.meeting_requests;
  v_from timestamptz;
  v_until timestamptz;
  v_moved boolean;
  v_overlaps int;
  v_message text := nullif(trim(p_message), '');
begin
  perform public.require_owner();
  select * into v_request from public.requests where id = p_request_id and kind = 'meeting' for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  select * into v_meeting from public.meeting_requests where request_id = p_request_id;
  v_from := coalesce(p_starts_at, v_meeting.starts_at);
  v_until := v_from + coalesce(make_interval(mins => p_minutes), v_meeting.ends_at - v_meeting.starts_at);
  v_moved := v_from <> v_meeting.starts_at or v_until <> v_meeting.ends_at;
  if not (v_request.status = 'pending' or (v_request.status = 'approved' and v_moved and v_meeting.ends_at > now())) then
    raise exception 'not_pending' using detail = 'This request was already decided or cancelled.';
  end if;
  if v_from <= now() then
    raise exception 'window_in_past' using detail = 'This time has already passed. Choose another one.';
  end if;
  if v_from > now() + interval '1 year' then
    raise exception 'too_far_ahead' using detail = 'Meetings can be at most one year ahead.';
  end if;
  if v_until - v_from not between interval '5 minutes' and interval '8 hours' then
    raise exception 'invalid_duration' using detail = 'Meetings can last between 5 minutes and 8 hours.';
  end if;
  if length(v_message) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  perform pg_advisory_xact_lock(hashtext('pizzicato.meetings'));
  if not coalesce(p_force, false) then
    v_overlaps := jsonb_array_length(public.meeting_check(
      p_request_id, v_from, (extract(epoch from v_until - v_from) / 60)::int) -> 'overlaps');
    if v_overlaps > 0 then
      raise exception 'meeting_conflict'
        using detail = case v_overlaps
          when 1 then 'Another approved meeting overlaps this time.'
          else format('%s approved meetings overlap this time.', v_overlaps) end;
    end if;
  end if;

  update public.meeting_requests
  set starts_at = v_from,
      ends_at = v_until,
      asked_for = case when v_from = coalesce(asked_for, starts_at) then null else coalesce(asked_for, starts_at) end,
      reminded_at = case when v_moved then null else reminded_at end
  where request_id = p_request_id;
  update public.requests
  set status = 'approved',
      -- The message of a meeting that is moved stays, unless there is a new one.
      response = coalesce(v_message, response),
      decided_at = coalesce(decided_at, now()),
      updated_at = now()
  where id = p_request_id;

  perform public.notify(
    v_request.requester_id,
    case
      when v_request.status = 'approved' then 'Meeting moved'
      when v_from <> v_meeting.starts_at then 'Meeting approved for another time'
      else 'Meeting approved'
    end,
    format('With %s: %s.', public.display_name(public.owner_id()), public.fmt_range(v_from, v_until))
      || case when v_from = v_meeting.starts_at then '' else format(
           case when v_request.status = 'approved' then ' It was %s.' else ' You asked for %s.' end,
           public.fmt_ts(v_meeting.starts_at)) end
      || coalesce(' ' || v_message, ''),
    p_request_id);
  perform public.audit(case when v_request.status = 'approved' then 'meeting.move' else 'request.approve' end,
    p_request_id, jsonb_build_object('kind', 'meeting', 'starts_at', v_from));
end $$;

-- Owner: call off an approved meeting.
create function public.cancel_meeting(p_request_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_meeting public.meeting_requests;
  v_reason text := nullif(trim(p_reason), '');
begin
  perform public.require_owner();
  if v_reason is null then
    raise exception 'reason_required' using detail = 'Please give a reason.';
  end if;
  if length(v_reason) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the reason.';
  end if;
  select * into v_request from public.requests where id = p_request_id and kind = 'meeting' for update;
  select * into v_meeting from public.meeting_requests where request_id = p_request_id;
  if v_request.status is distinct from 'approved' or v_meeting.ends_at <= now() then
    raise exception 'cannot_cancel' using detail = 'This meeting can no longer be cancelled.';
  end if;

  update public.requests
  set status = 'cancelled', response = v_reason, cancelled_at = now(), updated_at = now()
  where id = p_request_id;
  perform public.notify(
    v_request.requester_id,
    'Meeting cancelled',
    format('%s cancelled the meeting on %s. %s', public.display_name(public.owner_id()),
           public.fmt_range(v_meeting.starts_at, v_meeting.ends_at), v_reason),
    p_request_id);
  perform public.audit('meeting.cancel', p_request_id);
end $$;

-- -----------------------------------------------------------------------------
-- Decisions and reminders shared by all kinds of request
-- -----------------------------------------------------------------------------

create or replace function public.reject_request(p_request_id uuid, p_reason text) returns void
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
      when 'meeting' then 'Meeting request declined'
      else 'Rental application declined' end,
    v_reason,
    p_request_id);
  perform public.audit('request.reject', p_request_id, jsonb_build_object('kind', v_request.kind));
end $$;

create or replace function public.cancel_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_meeting public.meeting_requests;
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
  select * into v_meeting from public.meeting_requests where request_id = p_request_id;

  if v_request.status = 'pending' then
    v_ok := true;
  elsif v_request.status = 'approved' then
    v_ok := case v_request.kind
      when 'room' then exists (
        select 1 from public.room_requests rr where rr.request_id = p_request_id and rr.unlock_until > now())
      when 'rental' then exists (
        select 1 from public.rental_requests rr where rr.request_id = p_request_id and rr.picked_up_at is null)
      when 'meeting' then v_meeting.ends_at > now()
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

  if v_request.status = 'approved' and v_request.kind = 'meeting' then
    perform public.notify_owner(
      'Meeting cancelled',
      format('%s cancelled the meeting on %s.', public.display_name(auth.uid()),
             public.fmt_range(v_meeting.starts_at, v_meeting.ends_at)),
      p_request_id);
  elsif v_request.status = 'approved' then
    perform public.notify_owner(
      'Approved request cancelled',
      format('%s cancelled their approved %s request.', public.display_name(auth.uid()), v_request.kind),
      p_request_id);
  end if;
end $$;

create or replace function public.run_reminders() returns void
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

  -- Meetings starting within the hour: the member and you.
  for v_row in
    update public.meeting_requests m set reminded_at = now()
    from public.requests r
    where r.id = m.request_id and r.status = 'approved' and m.reminded_at is null
      and m.starts_at > now() and m.starts_at <= now() + interval '1 hour'
    returning r.id, r.requester_id, m.starts_at, m.ends_at
  loop
    perform public.notify(v_row.requester_id, 'Meeting soon',
      format('With %s: %s.', public.display_name(public.owner_id()), public.fmt_range(v_row.starts_at, v_row.ends_at)), v_row.id);
    perform public.notify_owner('Meeting soon',
      format('With %s: %s.', public.display_name(v_row.requester_id), public.fmt_range(v_row.starts_at, v_row.ends_at)), v_row.id);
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
-- Who may read and call what
-- =============================================================================

alter table public.meeting_settings enable row level security;
alter table public.meeting_requests enable row level security;

create policy "meeting settings: owner reads" on public.meeting_settings
  for select to authenticated using ((select public.is_owner()));

create policy "meeting requests: read" on public.meeting_requests
  for select to authenticated
  using ((select public.is_owner()) or (
    (select public.is_active_user())
    and exists (select 1 from public.requests r where r.id = request_id and r.requester_id = auth.uid())));

revoke all on public.meeting_settings, public.meeting_requests from anon, authenticated;
grant select on public.meeting_settings, public.meeting_requests to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.there(public.meeting_requests),
  public.meeting_times(int),
  public.meeting_check(uuid, timestamptz, int),
  public.save_meeting_settings(jsonb, jsonb, text, int, int),
  public.member_clocks(text),
  public.submit_meeting_request(timestamptz, int, text, text, text),
  public.approve_meeting_request(uuid, timestamptz, int, text, boolean),
  public.cancel_meeting(uuid, text)
to authenticated, service_role;

-- Internal helpers are not part of the API.
grant execute on function
  public.meeting_zone(),
  public.on_clock(timestamptz, text),
  public.fmt_ts(timestamptz),
  public.fmt_range(timestamptz, timestamptz),
  public.fmt_range(timestamptz, timestamptz, text),
  public.meet_by_text(text),
  public.free_meeting_starts(int, timestamptz, timestamptz)
to service_role;
revoke execute on function
  public.meeting_zone(),
  public.on_clock(timestamptz, text),
  public.fmt_ts(timestamptz),
  public.fmt_range(timestamptz, timestamptz),
  public.fmt_range(timestamptz, timestamptz, text),
  public.meet_by_text(text),
  public.free_meeting_starts(int, timestamptz, timestamptz)
from authenticated;
