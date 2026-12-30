-- =============================================================================
-- What both sides have to agree on, and ending early
--
--   * Meetings: when a time does not suit one of you, that one suggests another. It goes
--     back and forth until the other agrees, and then the meeting is booked. A booked
--     meeting is moved in the same way, and stays where it is until both agree.
--   * Visits and rentals: members can ask for more time, and you decide.
--   * Visits and rentals: members can complete them before their time is over.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Whose turn it is
-- -----------------------------------------------------------------------------

alter table public.requests
  -- Who has to answer next. Nobody, if there is nothing to answer.
  add column waits_for text check (waits_for in ('owner', 'member')),
  -- Ended before its time.
  add column completed_at timestamptz,
  add column completed_by text check (completed_by in ('owner', 'member'));
update public.requests set waits_for = 'owner' where status = 'pending';
create index requests_waits_for on public.requests (waits_for, updated_at) where waits_for is not null;
-- Your lists of requests begin with the newest ones. With these, the server does not look at all the others.
create index requests_created on public.requests (created_at desc);
create index requests_decided on public.requests (decided_at desc) where status = 'approved';

-- When a visit was to end, if it was completed before.
alter table public.room_requests add column booked_until timestamptz;

-- Since when a meeting has the time that it has now.
alter table public.meeting_requests add column set_at timestamptz not null default now();

create function public.handle_meeting_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.set_at := now();
  return new;
end $$;

create trigger on_meeting_time
  before update of starts_at, ends_at on public.meeting_requests
  for each row when ((old.starts_at, old.ends_at) is distinct from (new.starts_at, new.ends_at))
  execute function public.handle_meeting_time();

-- What one side would like to change about a request. The other one has to agree.
create table public.request_changes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  by_owner boolean not null,
  -- Meetings: another time. Visits and rentals: only another end.
  starts_at timestamptz,
  ends_at timestamptz not null,
  -- What it was to replace.
  instead_of timestamptz not null,
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(),
  -- 'agreed', 'declined', 'replaced' by another suggestion, 'taken_back', or 'closed' with the request.
  answer text check (answer in ('agreed', 'declined', 'replaced', 'taken_back', 'closed')),
  answer_note text check (length(answer_note) <= 2000),
  answered_at timestamptz,
  -- Visits and rentals: until when, if you did not give all the time that was asked for.
  agreed_until timestamptz,
  check ((answer is null) = (answered_at is null)),
  check (starts_at is null or ends_at > starts_at)
);
create index request_changes_request on public.request_changes (request_id, created_at);
-- One at a time.
create unique index request_changes_open on public.request_changes (request_id) where answer is null;

create function public.open_change(p_request_id uuid) returns public.request_changes
language sql stable security definer set search_path = '' as $$
  select c.* from public.request_changes c where c.request_id = p_request_id and c.answer is null
$$;

-- Every suggestion notifies somebody, so there is an end to it.
create function public.require_few_changes(p_request_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select count(*) from public.request_changes c where c.request_id = p_request_id) >= 50 then
    raise exception 'too_many_changes'
      using detail = 'This was changed very often already. Please start again with a new request.';
  end if;
end $$;

-- New requests wait for you. With the end of a request, there is nothing more to agree on.
create function public.handle_request_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then
      return new;
    end if;
    -- From a page that was open for a while, or from an older version of the app: only the time that was
    -- suggested last can still be approved.
    if new.status = 'approved' and exists (
      select 1 from public.request_changes c join public.meeting_requests m on m.request_id = c.request_id
      where c.request_id = new.id and c.answer is null
        and (c.by_owner or (c.starts_at, c.ends_at) is distinct from (m.starts_at, m.ends_at))
    ) then
      raise exception 'time_changed' using detail = 'Another time has been suggested meanwhile.';
    end if;
    update public.request_changes
    set answer = case when new.status = 'approved' then 'agreed' else 'closed' end, answered_at = now()
    where request_id = new.id and answer is null;
  end if;
  new.waits_for := case when new.status = 'pending' then 'owner' end;
  return new;
end $$;

create trigger on_request_status
  before insert or update of status on public.requests
  for each row execute function public.handle_request_status();

-- The same when an item is back, whoever said so.
create function public.handle_returned_rental() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.request_changes set answer = 'closed', answered_at = now()
  where request_id = new.request_id and answer is null;
  update public.requests set waits_for = null, updated_at = now() where id = new.request_id;
  return null;
end $$;

create trigger on_rental_returned
  after update of returned_at on public.rental_requests
  for each row when (old.returned_at is null and new.returned_at is not null)
  execute function public.handle_returned_rental();

-- As before, but the request is locked first, as everywhere: two people never wait for each other.
create or replace function public.mark_rental_returned(p_request_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  if length(p_note) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the note.';
  end if;
  perform 1 from public.requests where id = p_request_id for update;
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

-- A suggested time that is still open, on the other person's clock (computed column, see there() for
-- meetings).
create function public.there(p_change public.request_changes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.there(m)
  from jsonb_populate_record(null::public.meeting_requests, jsonb_build_object(
    'request_id', p_change.request_id, 'starts_at', p_change.starts_at, 'ends_at', p_change.ends_at)) as m
  where p_change.starts_at is not null and p_change.answer is null
$$;

-- -----------------------------------------------------------------------------
-- Meetings: free times
-- -----------------------------------------------------------------------------

-- As before, but a suggested time is taken as well, and somebody who changes a meeting can
-- choose a time that only this meeting takes.
drop function public.free_meeting_starts(int, timestamptz, timestamptz);
create function public.free_meeting_starts(
  p_minutes int,
  p_from timestamptz,
  p_until timestamptz,
  p_except uuid default null
) returns setof timestamptz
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
    select coalesce(range_agg(tstzrange(b.starts_at, b.ends_at)), '{}') as meetings
    from (
      select m.starts_at, m.ends_at
      from public.meeting_requests m
      join public.requests r on r.id = m.request_id
      where r.id is distinct from p_except and (
        r.status = 'approved'
        -- Once another time is suggested, the one from before is free again.
        or (r.status = 'pending' and not exists (
          select 1 from public.request_changes c where c.request_id = r.id and c.answer is null)))
      union all
      select c.starts_at, c.ends_at
      from public.request_changes c
      where c.answer is null and c.starts_at is not null and c.request_id is distinct from p_except
    ) as b
    where b.ends_at > p_from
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

-- Members: the free times of the next 60 days, on both clocks. For another time of a meeting
-- they already have, with its number.
drop function public.meeting_times(int);
create function public.meeting_times(p_minutes int, p_request_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text := public.meeting_zone();
  v_max int := (select s.max_minutes from public.meeting_settings s where s.id);
  v_minutes int := least(greatest(coalesce(p_minutes, 30), 15), v_max);
  v_mine uuid := (select r.id from public.requests r where r.id = p_request_id and r.requester_id = auth.uid());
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
      from public.free_meeting_starts(v_minutes, now(), now() + interval '60 days', v_mine) as t));
end $$;

-- -----------------------------------------------------------------------------
-- Meetings: another time
-- -----------------------------------------------------------------------------

-- How a time is written for one of the two. You also see the member's clock.
create function public.meeting_range(p_request_id uuid, p_for_owner boolean, p_from timestamptz, p_until timestamptz)
returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select public.fmt_range(p_from, p_until, p.timezone)
     from public.requests r join public.profiles p on p.id = r.requester_id
     where p_for_owner and r.id = p_request_id),
    public.fmt_range(p_from, p_until))
$$;

-- The one of the two who did not do it.
create function public.notify_other(p_request public.requests, p_by_owner boolean, p_title text, p_body text) returns void
language sql security definer set search_path = '' as $$
  select public.notify(
    case when p_by_owner then p_request.requester_id else public.owner_id() end, p_title, p_body, p_request.id)
$$;

-- Both sides: suggest another time for a meeting that is asked for, or booked.
create function public.suggest_meeting_time(
  p_request_id uuid,
  p_starts_at timestamptz,
  p_minutes int,
  p_note text default null,
  p_force boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean := public.is_owner();
  v_max int := (select s.max_minutes from public.meeting_settings s where s.id);
  v_ends_at timestamptz := p_starts_at + make_interval(mins => p_minutes);
  v_note text := nullif(trim(p_note), '');
  v_name text := public.display_name(auth.uid());
  v_request public.requests;
  v_meeting public.meeting_requests;
  v_open public.request_changes;
  v_now timestamptz; -- the start that counts so far
  v_until timestamptz;
  v_overlaps int;
  v_id uuid;
begin
  if not v_owner then
    perform public.require_feature('meetings');
  end if;
  if length(v_note) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;

  -- The request first and then all meetings, as everywhere: two people never wait for each other.
  select * into v_request from public.requests
  where id = p_request_id and kind = 'meeting' and (v_owner or requester_id = auth.uid())
  for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  perform pg_advisory_xact_lock(hashtext('pizzicato.meetings'));
  select * into v_meeting from public.meeting_requests where request_id = p_request_id;
  if v_request.status not in ('pending', 'approved') or (v_request.status = 'approved' and v_meeting.ends_at <= now()) then
    raise exception 'not_pending' using detail = 'This request was already decided or cancelled.';
  end if;
  perform public.require_few_changes(p_request_id);
  v_open := public.open_change(p_request_id);
  v_now := coalesce(v_open.starts_at, v_meeting.starts_at);
  v_until := coalesce(v_open.ends_at, v_meeting.ends_at);
  if (p_starts_at = v_now and v_ends_at = v_until)
     or (v_request.status = 'approved' and p_starts_at = v_meeting.starts_at and v_ends_at = v_meeting.ends_at) then
    raise exception 'same_time' using detail = 'This is the time that you already have. Please choose another one.';
  end if;

  if v_owner then
    if p_starts_at is null or p_starts_at <= now() then
      raise exception 'window_in_past' using detail = 'This time has already passed. Choose another one.';
    end if;
    if p_starts_at > now() + interval '1 year' then
      raise exception 'too_far_ahead' using detail = 'Meetings can be at most one year ahead.';
    end if;
    if p_minutes is null or p_minutes not between 5 and 480 then
      raise exception 'invalid_duration' using detail = 'Meetings can last between 5 minutes and 8 hours.';
    end if;
    v_overlaps := jsonb_array_length(public.meeting_check(p_request_id, p_starts_at, p_minutes) -> 'overlaps');
    if v_overlaps > 0 and not coalesce(p_force, false) then
      raise exception 'meeting_conflict'
        using detail = case v_overlaps
          when 1 then 'Another approved meeting overlaps this time.'
          else format('%s approved meetings overlap this time.', v_overlaps) end;
    end if;
  else
    if p_minutes is null or p_minutes not between 15 and v_max then
      raise exception 'invalid_duration'
        using detail = format('Meetings can last between 15 min and %s.', public.fmt_minutes(v_max));
    end if;
    if p_starts_at is null or p_starts_at > now() + interval '60 days' or not exists (
      select 1 from public.free_meeting_starts(p_minutes, p_starts_at, p_starts_at + interval '1 second', p_request_id) as t
      where t = p_starts_at
    ) then
      raise exception 'time_not_free' using detail = 'This time is no longer free. Please choose another one.';
    end if;
  end if;

  update public.request_changes set answer = 'replaced', answered_at = now() where id = v_open.id;
  insert into public.request_changes (request_id, by_owner, starts_at, ends_at, instead_of, note)
  values (p_request_id, v_owner, p_starts_at, v_ends_at,
          case when v_request.status = 'approved' then v_meeting.starts_at else v_now end, v_note)
  returning id into v_id;
  update public.requests
  set waits_for = case when v_owner then 'member' else 'owner' end, updated_at = now()
  where id = p_request_id;

  if v_request.status = 'approved' then
    perform public.notify_other(v_request, v_owner, 'New time for a meeting',
      format('%s would like to move the meeting from %s to %s.', v_name, public.fmt_ts(v_meeting.starts_at),
             public.meeting_range(p_request_id, not v_owner, p_starts_at, v_ends_at)) || coalesce(' ' || v_note, ''));
  else
    perform public.notify_other(v_request, v_owner, 'Another meeting time',
      format('%s suggests %s instead of %s.', v_name,
             public.meeting_range(p_request_id, not v_owner, p_starts_at, v_ends_at), public.fmt_ts(v_now))
        || coalesce(' ' || v_note, ''));
  end if;
  perform public.audit('meeting.suggest', p_request_id, jsonb_build_object('starts_at', p_starts_at));
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Visits and rentals: more time
-- -----------------------------------------------------------------------------

-- What a visit or a rental is about, in a text: "Studio A" or "2 × Tripod".
create function public.about(p_request_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select rr.room_name from public.room_requests rr where rr.request_id = p_request_id),
    (select format('%s × %s', rr.quantity, rr.item_name) from public.rental_requests rr where rr.request_id = p_request_id))
$$;

-- Members: ask to keep a room or an item for longer.
create function public.ask_for_more_time(p_request_id uuid, p_until timestamptz, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_visit public.room_requests;
  v_rental public.rental_requests;
  v_end timestamptz; -- so far
  v_note text := nullif(trim(p_note), '');
  v_id uuid;
begin
  if not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  if length(v_note) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  select * into v_request from public.requests
  where id = p_request_id and requester_id = auth.uid() and kind in ('room', 'rental')
  for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  perform public.require_feature(case v_request.kind when 'room' then 'rooms' else 'rentals' end::public.app_feature);

  if v_request.kind = 'room' then
    select * into v_visit from public.room_requests where request_id = p_request_id;
    v_end := v_visit.unlock_until;
    if v_request.status <> 'approved' or v_request.completed_at is not null or v_end <= now() then
      raise exception 'visit_over' using detail = 'This visit is already over. Please send a new request.';
    end if;
    if p_until - v_visit.unlock_from > interval '30 days' then
      raise exception 'too_long' using detail = 'A visit can last at most 30 days.';
    end if;
  else
    select * into v_rental from public.rental_requests where request_id = p_request_id;
    v_end := v_rental.return_at;
    if v_request.status <> 'approved' or v_rental.returned_at is not null then
      raise exception 'rental_over' using detail = 'This rental is already over. Please send a new request.';
    end if;
    if p_until - v_rental.pickup_at > interval '365 days' then
      raise exception 'too_long' using detail = 'Rentals can be at most one year ahead and one year long.';
    end if;
  end if;
  if p_until is null or p_until <= v_end or p_until <= now() then
    raise exception 'invalid_time_range' using detail = 'The new end must be later than the old one.';
  end if;
  perform public.require_few_changes(p_request_id);

  update public.request_changes set answer = 'replaced', answered_at = now()
  where request_id = p_request_id and answer is null;
  insert into public.request_changes (request_id, by_owner, ends_at, instead_of, note)
  values (p_request_id, false, p_until, v_end, v_note)
  returning id into v_id;
  update public.requests set waits_for = 'owner', updated_at = now() where id = p_request_id;

  perform public.notify_owner(
    'More time requested',
    format('%s · %s · until %s instead of %s.', public.display_name(auth.uid()), public.about(p_request_id),
           public.fmt_ts(p_until), public.fmt_ts(v_end)) || coalesce(' ' || v_note, ''),
    p_request_id);
  return v_id;
end $$;

-- How many can be borrowed for a period. p_except_id leaves out one request, for whoever may see it: an
-- item that is overdue would otherwise be in the way of its own later return.
drop function public.item_availability(uuid, timestamptz, timestamptz);
create function public.item_availability(
  p_item_id uuid,
  p_from timestamptz,
  p_until timestamptz,
  p_except_id uuid default null
) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  v_quantity int;
  v_except uuid := (
    select r.id from public.requests r
    where r.id = p_except_id and (public.is_owner() or r.requester_id = auth.uid()));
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
  return greatest(v_quantity - public.item_reserved_quantity(p_item_id, p_from, p_until, v_except), 0);
end $$;

-- -----------------------------------------------------------------------------
-- The answer
-- -----------------------------------------------------------------------------

-- The other side: agree to a change, or leave everything as it is. You can give less time than a
-- member has asked for.
create function public.answer_change(
  p_change_id uuid,
  p_agree boolean,
  p_note text default null,
  p_until timestamptz default null,
  p_force boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean := public.is_owner();
  v_note text := nullif(trim(p_note), '');
  v_name text := public.display_name(auth.uid());
  v_change public.request_changes;
  v_request public.requests;
  v_meeting public.meeting_requests;
  v_visit public.room_requests;
  v_rental public.rental_requests;
  v_until timestamptz;
  v_free int;
  v_overlaps int;
begin
  if not v_owner and not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  if not v_owner and p_agree then
    perform public.require_feature('meetings'); -- you only suggest times for these
  end if;
  if length(v_note) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;

  select r.* into v_request
  from public.requests r join public.request_changes c on c.request_id = r.id
  where c.id = p_change_id and (v_owner or r.requester_id = auth.uid())
  for update of r;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  perform pg_advisory_xact_lock(hashtext('pizzicato.meetings'));
  select * into v_change from public.request_changes where id = p_change_id;
  if v_change.answer is not null then
    raise exception 'not_open' using detail = 'This is no longer up to date. Please look at it again.';
  end if;
  if v_change.by_owner = v_owner then
    raise exception 'not_allowed' using detail = 'Only the other side can answer this.';
  end if;

  if v_request.kind = 'meeting' then
    select * into v_meeting from public.meeting_requests where request_id = v_request.id;
    if not coalesce(p_agree, false) then
      if v_request.status = 'pending' then
        raise exception 'needs_time' using detail = 'Suggest another time, or end the request.';
      end if;
      perform public.notify_other(v_request, v_owner, 'Meeting time stays',
        format('%s cannot move the meeting. It stays at %s.', v_name,
               public.meeting_range(v_request.id, not v_owner, v_meeting.starts_at, v_meeting.ends_at))
          || coalesce(' ' || v_note, ''));
    else
      if v_request.status = 'approved' and v_meeting.ends_at <= now() then
        raise exception 'not_open' using detail = 'This is no longer up to date. Please look at it again.';
      end if;
      if v_change.starts_at <= now() then
        raise exception 'window_in_past' using detail = 'This time has already passed. Choose another one.';
      end if;
      v_overlaps := (
        select count(*) from public.meeting_requests m join public.requests r on r.id = m.request_id
        where r.status = 'approved' and r.id <> v_request.id
          and m.starts_at < v_change.ends_at and m.ends_at > v_change.starts_at
          -- You knew what was in the way when you suggested this time, but not what has come there since.
          and (v_owner or v_change.created_at < greatest(r.decided_at, m.set_at)));
      if v_overlaps > 0 and v_owner and not coalesce(p_force, false) then
        raise exception 'meeting_conflict'
          using detail = case v_overlaps
            when 1 then 'Another approved meeting overlaps this time.'
            else format('%s approved meetings overlap this time.', v_overlaps) end;
      elsif v_overlaps > 0 and not v_owner then
        raise exception 'time_not_free' using detail = 'This time is no longer free. Please choose another one.';
      end if;

      update public.meeting_requests
      set starts_at = v_change.starts_at,
          ends_at = v_change.ends_at,
          asked_for = case when v_change.starts_at = coalesce(asked_for, starts_at) then null else coalesce(asked_for, starts_at) end,
          reminded_at = null
      where request_id = v_request.id;
      perform public.notify_other(v_request, v_owner, 'Meeting confirmed',
        format('With %s: %s.', v_name,
               public.meeting_range(v_request.id, not v_owner, v_change.starts_at, v_change.ends_at))
          || coalesce(' ' || v_note, ''));
    end if;

  else -- more time for a visit or a rental, for you to decide
    v_until := coalesce(p_until, v_change.ends_at);
    if not coalesce(p_agree, false) then
      perform public.notify(v_request.requester_id, 'Not extended',
        format('%s: it stays until %s.', public.about(v_request.id), public.fmt_ts(v_change.instead_of))
          || coalesce(' ' || v_note, ''), v_request.id);
    else
      if v_until <= v_change.instead_of then
        raise exception 'invalid_time_range' using detail = 'The new end must be later than the old one.';
      end if;
      if v_until <= now() then
        raise exception 'window_in_past' using detail = 'This time has already passed. Choose another one.';
      end if;
      if v_request.kind = 'room' then
        select * into v_visit from public.room_requests where request_id = v_request.id;
        if v_visit.room_id is not null and not coalesce(p_force, false) then
          v_overlaps := (select count(*) from public.room_conflicts(v_visit.room_id, v_visit.unlock_until, v_until, v_request.id));
          if v_overlaps > 0 then
            raise exception 'room_conflict'
              using detail = format('%s approved visit(s) overlap this time.', v_overlaps);
          end if;
        end if;
        update public.room_requests set unlock_until = v_until where request_id = v_request.id;
      else
        select * into v_rental from public.rental_requests where request_id = v_request.id;
        -- An item that you have deleted since is not needed by anybody else.
        if v_rental.item_id is not null and not coalesce(p_force, false) then
          v_free := (select i.quantity from public.items i where i.id = v_rental.item_id)
            - public.item_reserved_quantity(v_rental.item_id, v_rental.return_at, v_until, v_request.id);
          if v_rental.quantity > v_free then
            raise exception 'not_available'
              using detail = format('Only %s free for those dates.', greatest(v_free, 0));
          end if;
        end if;
        update public.rental_requests
        set return_at = v_until, due_reminded_at = null, overdue_notified_at = null
        where request_id = v_request.id;
      end if;
      perform public.notify(v_request.requester_id, 'More time approved',
        format('%s: until %s.', public.about(v_request.id), public.fmt_ts(v_until)) || coalesce(' ' || v_note, ''),
        v_request.id);
    end if;
  end if;

  update public.request_changes
  set answer = case when coalesce(p_agree, false) then 'agreed' else 'declined' end,
      answer_note = v_note,
      answered_at = now(),
      agreed_until = case when p_agree and v_until is distinct from v_change.ends_at then v_until end
  where id = p_change_id;
  update public.requests
  set status = 'approved',
      waits_for = null,
      -- Your last message counts, as it can have the link to a call.
      response = case
        when v_request.kind = 'meeting' and p_agree then
          coalesce(case when v_owner then v_note else v_change.note end, response)
        else response end,
      decided_at = coalesce(decided_at, now()),
      updated_at = now()
  where id = v_request.id;
  perform public.audit(case when p_agree then 'change.agree' else 'change.decline' end, v_request.id,
    jsonb_build_object('kind', v_request.kind));
end $$;

-- Whoever has asked for a change can take it back until it is answered. Then the last time that the
-- other side has suggested counts again, if there is one.
create function public.take_back_change(p_change_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean := public.is_owner();
  v_request public.requests;
begin
  if not v_owner and not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  select r.* into v_request
  from public.requests r join public.request_changes c on c.request_id = r.id
  where c.id = p_change_id and c.by_owner = v_owner and (v_owner or r.requester_id = auth.uid())
  for update of r;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;
  update public.request_changes set answer = 'taken_back', answered_at = now() where id = p_change_id and answer is null;
  if not found then
    raise exception 'not_open' using detail = 'This is no longer up to date. Please look at it again.';
  end if;

  -- A suggestion and the one that it replaced have the same moment.
  with recursive before (id, by_owner, created_at) as (
    select c.id, c.by_owner, c.created_at from public.request_changes c where c.id = p_change_id
    union all
    select c.id, c.by_owner, c.created_at
    from public.request_changes c join before b on c.answered_at = b.created_at
    where c.request_id = v_request.id and c.answer = 'replaced' and b.by_owner = v_owner
  )
  update public.request_changes c set answer = null, answered_at = null
  from before b where c.id = b.id and b.by_owner <> v_owner;
  update public.requests
  set waits_for = case when found then case when v_owner then 'owner' else 'member' end
                       when status = 'pending' then 'owner' end,
      updated_at = now()
  where id = v_request.id;
end $$;

-- -----------------------------------------------------------------------------
-- Completed before its time
-- -----------------------------------------------------------------------------

-- Members: a visit is over, or an item is back. You: end a visit.
create function public.complete_request(p_request_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean := public.is_owner();
  v_note text := nullif(trim(p_note), '');
  v_name text := public.display_name(auth.uid());
  v_request public.requests;
  v_visit public.room_requests;
  v_rental public.rental_requests;
begin
  if not v_owner and not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  if length(v_note) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the note.';
  end if;
  select * into v_request from public.requests
  where id = p_request_id and (v_owner or requester_id = auth.uid()) and kind in ('room', 'rental')
  for update;
  if not found then
    raise exception 'request_not_found' using detail = 'This request does not exist.';
  end if;

  if v_request.kind = 'room' then
    select * into v_visit from public.room_requests where request_id = p_request_id;
    if v_request.status <> 'approved' or v_request.completed_at is not null or v_visit.unlock_until <= now() then
      raise exception 'cannot_complete' using detail = 'This is already over.';
    end if;
    if v_visit.unlock_from > now() then
      raise exception 'not_started' using detail = 'This has not started yet.';
    end if;
    -- From now on, others can have the room.
    update public.room_requests
    set booked_until = unlock_until, unlock_until = greatest(now(), unlock_from + interval '1 second')
    where request_id = p_request_id;
    perform public.notify_other(v_request, v_owner,
      case when v_owner then 'Visit ended' else 'Visit completed' end,
      format(case when v_owner then '%s has ended your visit: %s is closed now.' else '%s has finished. %s is free again.' end,
             v_name, v_visit.room_name)
        || coalesce(' ' || v_note, ''));
  else
    if v_owner then -- who has mark_rental_returned() for this
      raise exception 'request_not_found' using detail = 'This request does not exist.';
    end if;
    select * into v_rental from public.rental_requests where request_id = p_request_id;
    if v_request.status <> 'approved' or v_rental.returned_at is not null then
      raise exception 'cannot_complete' using detail = 'This is already over.';
    end if;
    if v_rental.picked_up_at is null and v_rental.pickup_at > now() then
      raise exception 'not_started' using detail = 'This has not started yet.';
    end if;
    update public.rental_requests
    set picked_up_at = coalesce(picked_up_at, pickup_at), returned_at = now(), return_note = v_note
    where request_id = p_request_id;
    perform public.notify_owner('Item returned',
      format('%s says that %s × %s is back.', v_name, v_rental.quantity, v_rental.item_name) || coalesce(' ' || v_note, ''),
      p_request_id);
  end if;

  update public.request_changes set answer = 'closed', answered_at = now()
  where request_id = p_request_id and answer is null;
  update public.requests
  set completed_at = now(), completed_by = case when v_owner then 'owner' else 'member' end,
      waits_for = null, updated_at = now()
  where id = p_request_id;
  perform public.audit('request.complete', p_request_id, jsonb_build_object('kind', v_request.kind));
end $$;

-- Owner: a member said that an item is back, but it is not.
create function public.reopen_rental(p_request_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.requests;
  v_rental public.rental_requests;
  v_note text := nullif(trim(p_note), '');
begin
  perform public.require_owner();
  if length(v_note) > 2000 then
    raise exception 'text_too_long' using detail = 'Please shorten the note.';
  end if;
  update public.requests set completed_at = null, completed_by = null, updated_at = now()
  where id = p_request_id and kind = 'rental' and status = 'approved' and completed_by = 'member'
  returning * into v_request;
  if not found then
    raise exception 'invalid_state' using detail = 'This item was not returned by the member.';
  end if;
  update public.rental_requests set returned_at = null, return_note = null, overdue_notified_at = null
  where request_id = p_request_id
  returning * into v_rental;
  perform public.notify(v_request.requester_id, 'Item not back yet',
    format('%s says that %s × %s is not back yet.', public.display_name(auth.uid()), v_rental.quantity, v_rental.item_name)
      || coalesce(' ' || v_note, ''), p_request_id);
  perform public.audit('rental.reopen', p_request_id);
end $$;

-- -----------------------------------------------------------------------------
-- Reminders
-- -----------------------------------------------------------------------------

-- As before, except for meetings: from version 1.0.2 on, each phone reminds its person itself, to
-- the minute and as long before as they like.
create or replace function public.run_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
begin
  -- What nobody has answered: once the time that was suggested has passed, or the booked meeting is over. A
  -- meeting that is not booked yet then waits for you again.
  with old as (
    update public.request_changes c set answer = 'closed', answered_at = now()
    from public.requests r
    where r.id = c.request_id and c.answer is null and case r.status
      when 'approved' then coalesce(c.starts_at, c.ends_at) <= now()
        or exists (select 1 from public.meeting_requests m where m.request_id = r.id and m.ends_at <= now())
      else c.by_owner and c.starts_at <= now() end
    returning c.request_id
  )
  update public.requests r
  set waits_for = case when r.status = 'pending' then 'owner' end, updated_at = now()
  from old where r.id = old.request_id;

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

  -- Meetings starting within the hour: whoever of the two has an older version.
  for v_row in
    update public.meeting_requests m set reminded_at = now()
    from public.requests r
    where r.id = m.request_id and r.status = 'approved' and m.reminded_at is null
      and m.starts_at > now() and m.starts_at <= now() + interval '1 hour'
    returning r.id, r.requester_id, m.starts_at, m.ends_at
  loop
    insert into public.notifications (user_id, title, body, request_id)
    select who.id, 'Meeting soon',
           format('With %s: %s.', public.display_name(who.other), public.fmt_range(v_row.starts_at, v_row.ends_at)), v_row.id
    from (values (v_row.requester_id, public.owner_id()), (public.owner_id(), v_row.requester_id)) as who (id, other)
    where who.id is not null and not exists (
      select 1 from public.device_sessions d where d.user_id = who.id and d.app_version is not null);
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

alter table public.request_changes enable row level security;

create policy "request changes: read" on public.request_changes
  for select to authenticated
  using ((select public.is_owner()) or (
    (select public.is_active_user())
    and exists (select 1 from public.requests r where r.id = request_changes.request_id and r.requester_id = auth.uid())));

revoke all on public.request_changes from anon, authenticated;
grant select on public.request_changes to authenticated;
grant all on public.request_changes to service_role;

revoke execute on function
  public.handle_meeting_time(),
  public.open_change(uuid),
  public.require_few_changes(uuid),
  public.handle_request_status(),
  public.handle_returned_rental(),
  public.there(public.request_changes),
  public.free_meeting_starts(int, timestamptz, timestamptz, uuid),
  public.meeting_times(int, uuid),
  public.meeting_range(uuid, boolean, timestamptz, timestamptz),
  public.notify_other(public.requests, boolean, text, text),
  public.suggest_meeting_time(uuid, timestamptz, int, text, boolean),
  public.about(uuid),
  public.ask_for_more_time(uuid, timestamptz, text),
  public.item_availability(uuid, timestamptz, timestamptz, uuid),
  public.answer_change(uuid, boolean, text, timestamptz, boolean),
  public.take_back_change(uuid),
  public.complete_request(uuid, text),
  public.reopen_rental(uuid, text)
from public, anon, authenticated;
grant execute on function
  public.there(public.request_changes),
  public.meeting_times(int, uuid),
  public.suggest_meeting_time(uuid, timestamptz, int, text, boolean),
  public.ask_for_more_time(uuid, timestamptz, text),
  public.item_availability(uuid, timestamptz, timestamptz, uuid),
  public.answer_change(uuid, boolean, text, timestamptz, boolean),
  public.take_back_change(uuid),
  public.complete_request(uuid, text),
  public.reopen_rental(uuid, text)
to authenticated, service_role;
grant execute on function
  public.handle_meeting_time(),
  public.open_change(uuid),
  public.require_few_changes(uuid),
  public.handle_request_status(),
  public.handle_returned_rental(),
  public.free_meeting_starts(int, timestamptz, timestamptz, uuid),
  public.meeting_range(uuid, boolean, timestamptz, timestamptz),
  public.notify_other(public.requests, boolean, text, text),
  public.about(uuid)
to service_role;
