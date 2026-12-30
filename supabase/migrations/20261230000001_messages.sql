-- =============================================================================
-- Messages from you to members
--
-- A message is a text that covers the whole app on the member's phone until the member
-- confirms it. You see who has confirmed it, and when. It arrives as a notification too.
-- =============================================================================

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index messages_created on public.messages (created_at desc);

create table public.message_recipients (
  -- Live updates tell every phone the key of a row that is deleted, so the key says nothing about who it was for.
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  confirmed_at timestamptz,
  unique (message_id, user_id)
);
create index message_recipients_user on public.message_recipients (user_id);

-- -----------------------------------------------------------------------------
-- Notifications know what they are about
-- -----------------------------------------------------------------------------

alter table public.notifications
  -- They go with the message when you delete it.
  add column message_id uuid references public.messages (id) on delete cascade,
  -- The page that a tap opens, for news that has no request.
  add column page text check (page in ('location'));

drop function public.notify_owner(text, text, uuid);
drop function public.notify(uuid, text, text, uuid);

create function public.notify(
  p_user_id uuid,
  p_title text,
  p_body text,
  p_request_id uuid default null,
  p_message_id uuid default null,
  p_page text default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, title, body, request_id, message_id, page)
  select p_user_id, p_title, p_body, p_request_id, p_message_id, p_page
  where p_user_id is not null
$$;

create function public.notify_owner(p_title text, p_body text, p_request_id uuid default null, p_page text default null)
returns void
language sql security definer set search_path = '' as $$
  select public.notify(public.owner_id(), p_title, p_body, p_request_id, null, p_page)
$$;

-- -----------------------------------------------------------------------------
-- Sending and confirming
-- -----------------------------------------------------------------------------

-- Owner: send a message to some members.
create function public.send_message(p_user_ids uuid[], p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_body text := btrim(p_body, E' \t\r\n');
  v_users uuid[] := array(select distinct u from unnest(p_user_ids) as u);
  v_user uuid;
  v_id uuid;
begin
  perform public.require_owner();
  if nullif(v_body, '') is null then
    raise exception 'message_required' using detail = 'Please write a message.';
  end if;
  if length(v_body) > 4000 then
    raise exception 'text_too_long' using detail = 'Please shorten the message.';
  end if;
  if cardinality(v_users) = 0 then
    raise exception 'no_members' using detail = 'Choose at least one member.';
  end if;
  if exists (
    select 1 from unnest(v_users) as u
    left join public.profiles p on p.id = u and p.role = 'member' and p.is_active
    where p.id is null
  ) then
    raise exception 'account_not_found' using detail = 'One of these accounts is disabled or deleted.';
  end if;

  insert into public.messages (body) values (v_body) returning id into v_id;
  insert into public.message_recipients (message_id, user_id) select v_id, u from unnest(v_users) as u;
  foreach v_user in array v_users loop
    perform public.notify(v_user, 'New message', v_body, null, v_id);
  end loop;
  perform public.audit('message.send', v_id, jsonb_build_object('users', to_jsonb(v_users)));
  return v_id;
end $$;

-- Members: confirm a message that you sent to them. One that you have deleted by then is no error.
create function public.confirm_message(p_message_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  update public.message_recipients set confirmed_at = now()
  where message_id = p_message_id and user_id = auth.uid() and confirmed_at is null;
  update public.notifications set read_at = now()
  where message_id = p_message_id and user_id = auth.uid() and read_at is null;
end $$;

-- Owner: delete a message. It also goes away on the phones where it still waits.
create function public.delete_message(p_message_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  delete from public.messages where id = p_message_id;
  if not found then
    raise exception 'not_found' using detail = 'This message does not exist.';
  end if;
  perform public.audit('message.delete', p_message_id);
end $$;

-- =============================================================================
-- Who may read and call what
-- =============================================================================

alter table public.messages enable row level security;
alter table public.message_recipients enable row level security;

create policy "message recipients: read" on public.message_recipients
  for select to authenticated
  using ((select public.is_owner()) or (user_id = auth.uid() and (select public.is_active_user())));

create policy "messages: read" on public.messages
  for select to authenticated
  using ((select public.is_owner()) or (
    (select public.is_active_user())
    and exists (select 1 from public.message_recipients r where r.message_id = messages.id and r.user_id = auth.uid())));

revoke all on public.messages, public.message_recipients from anon, authenticated;
grant select on public.messages, public.message_recipients to authenticated;
grant all on public.messages, public.message_recipients to service_role;

revoke execute on function
  public.notify(uuid, text, text, uuid, uuid, text),
  public.notify_owner(text, text, uuid, text),
  public.send_message(uuid[], text),
  public.confirm_message(uuid),
  public.delete_message(uuid)
from public, anon, authenticated;
grant execute on function
  public.send_message(uuid[], text),
  public.confirm_message(uuid),
  public.delete_message(uuid)
to authenticated, service_role;
grant execute on function
  public.notify(uuid, text, text, uuid, uuid, text),
  public.notify_owner(text, text, uuid, text)
to service_role;

-- You see at once when somebody confirms.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.message_recipients;
  end if;
end $$;
