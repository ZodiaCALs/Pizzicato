-- =============================================================================
-- Nicknames, and the version of the app on each phone
--
--   * Everybody can choose a nickname. Requests, notifications and messages then show it
--     instead of the name that you gave the account. You still see both.
--   * You see which version of the app each person uses.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Nicknames
-- -----------------------------------------------------------------------------

alter table public.profiles add column nickname text check (length(nickname) between 1 and 40);

-- What is left of a name to compare it with others: no spaces, nothing that nobody sees, and one way to
-- write each letter.
create function public.name_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(normalize(p_name, NFKC),
    '[\s\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E'
      || '\u2060-\u206F\u2800\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFB\U000E0000-\U000E0FFF]', '', 'g'))
$$;
create unique index profiles_nickname on public.profiles (public.name_key(nickname));

-- What somebody is called, in every text of the server.
create or replace function public.display_name(p_user_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select coalesce(p.nickname, p.display_name) from public.profiles p where p.id = p_user_id), 'Someone')
$$;

-- The same as a column of an account, for the app (computed column).
create function public.called(p_profile public.profiles) returns text
language sql stable set search_path = '' as $$
  select coalesce(p_profile.nickname, p_profile.display_name)
$$;

create or replace function public.profile_json(p public.profiles) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'nickname', p.nickname,
    'role', p.role,
    'features', to_jsonb(p.features),
    'needs_lock', p.needs_lock,
    'owner_name', public.display_name(public.owner_id())
  )
$$;

-- Everybody for themselves, and you for everybody. Without a nickname, the name counts again.
create function public.set_nickname(p_nickname text default null, p_user_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := coalesce(p_user_id, auth.uid());
  -- Without characters that nobody sees, or that turn the rest of a line around.
  v_nickname text := nullif(trim(regexp_replace(regexp_replace(p_nickname,
    '[\u0001-\u0008\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', '', 'g'), '\s+', ' ', 'g')), '');
begin
  if v_user is distinct from auth.uid() then
    perform public.require_owner();
  elsif not public.is_active_user() then
    raise exception 'not_allowed' using detail = 'Please sign in again.';
  end if;
  if length(v_nickname) > 40 or public.name_key(v_nickname) = '' then
    raise exception 'invalid_name' using detail = 'Nicknames are up to 40 characters.';
  end if;
  -- Nobody can pass for somebody else.
  if exists (
    select 1 from public.profiles p
    where p.id <> v_user
      and public.name_key(v_nickname) in (public.name_key(p.nickname), public.name_key(p.display_name), p.username)
  ) then
    raise exception 'name_taken' using detail = 'Somebody else already has this name.';
  end if;
  update public.profiles set nickname = v_nickname where id = v_user;
  if not found then
    raise exception 'account_not_found' using detail = 'This account does not exist.';
  end if;
  perform public.audit('account.nickname', v_user, jsonb_build_object('nickname', v_nickname));
end $$;

-- -----------------------------------------------------------------------------
-- The version of the app
-- -----------------------------------------------------------------------------

-- Versions before 1.0.2 do not say which one they are.
alter table public.device_sessions add column app_version text check (length(app_version) <= 40);

-- What it did so far has another name now, as the app sends one thing more.
alter function public.register_device(text, text, text) rename to register_this_device;

create function public.register_device(
  p_device_id text,
  p_device_name text default null,
  p_timezone text default null,
  p_app_version text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_profile jsonb := public.register_this_device(p_device_id, p_device_name, p_timezone);
begin
  update public.device_sessions set app_version = left(p_app_version, 40)
  where user_id = auth.uid() and app_version is distinct from left(p_app_version, 40);
  return v_profile;
end $$;

-- =============================================================================
-- Who may call what
-- =============================================================================

revoke execute on function
  public.name_key(text),
  public.called(public.profiles),
  public.set_nickname(text, uuid),
  public.register_device(text, text, text, text),
  public.register_this_device(text, text, text)
from public, anon, authenticated;
grant execute on function
  public.called(public.profiles),
  public.set_nickname(text, uuid),
  public.register_device(text, text, text, text)
to authenticated, service_role;
grant execute on function public.name_key(text), public.register_this_device(text, text, text) to service_role;
