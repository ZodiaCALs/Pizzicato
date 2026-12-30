-- =============================================================================
-- Accounts: everything about them can be done in the app
--
--   * You can change every username, your own as well. The sign-in service keeps it
--     as an address, <username>@<login domain>, and the profile follows that address.
--   * You decide for each account whether the app asks for a fingerprint, a face or the
--     phone's screen lock at every start.
-- =============================================================================

alter table public.profiles add column needs_lock boolean not null default true;

-- What the app knows about the account it is signed in to. Members get your name as
-- well, because they cannot read your profile.
create or replace function public.profile_json(p public.profiles) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'display_name', p.display_name,
    'role', p.role,
    'features', to_jsonb(p.features),
    'needs_lock', p.needs_lock,
    'owner_name', public.display_name(public.owner_id())
  )
$$;

-- -----------------------------------------------------------------------------
-- Usernames
-- -----------------------------------------------------------------------------

create function public.username_of(p_email text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_domain text := public.login_domain();
  v_email text := lower(coalesce(p_email, ''));
  v_username text := split_part(v_email, '@', 1);
begin
  if right(v_email, length(v_domain) + 1) <> '@' || v_domain then
    raise exception 'Pizzicato accounts must use the email form <username>@%', v_domain;
  end if;
  if v_username !~ '^[a-z0-9][a-z0-9_.-]{2,31}$' then
    raise exception 'Usernames are 3-32 characters: a-z, 0-9, dot, dash or underscore';
  end if;
  return v_username;
end $$;

create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_username text := public.username_of(new.email);
  v_first boolean := not exists (select 1 from public.profiles);
begin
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

create function public.handle_changed_auth_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set username = public.username_of(new.email) where id = new.id;
  return new;
end $$;

create trigger on_auth_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_changed_auth_email();

-- In case an address was changed before this was here.
update public.profiles p set username = public.username_of(u.email)
from auth.users u
where u.id = p.id
  and split_part(lower(u.email), '@', 2) = public.login_domain()
  and p.username <> split_part(lower(u.email), '@', 1);

-- -----------------------------------------------------------------------------
-- The lock
-- -----------------------------------------------------------------------------

-- Owner: whether the app is locked at every start, for a member or for yourself.
create function public.owner_set_lock(p_user_id uuid, p_needs_lock boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  update public.profiles set needs_lock = coalesce(p_needs_lock, true) where id = p_user_id;
  if not found then
    raise exception 'account_not_found' using detail = 'This account does not exist.';
  end if;
  perform public.audit('account.lock', p_user_id, jsonb_build_object('needs_lock', coalesce(p_needs_lock, true)));
end $$;

-- =============================================================================
-- Who may call what
-- =============================================================================

revoke execute on function
  public.username_of(text),
  public.handle_changed_auth_email(),
  public.owner_set_lock(uuid, boolean)
from public, anon, authenticated;
grant execute on function public.owner_set_lock(uuid, boolean) to authenticated, service_role;
grant execute on function public.username_of(text), public.handle_changed_auth_email() to service_role;
