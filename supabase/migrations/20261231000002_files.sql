-- =============================================================================
-- Files: who has downloaded what, and hidden files
--
--   * You see every download: who, when, and on which phone. The list keeps the names of
--     files that you have deleted since.
--   * A hidden file or folder is not shared with the folder around it. Only the people see it
--     with whom you share the file or folder itself.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Downloads
-- -----------------------------------------------------------------------------

alter table public.file_views
  add column file_name text,
  -- The phone, and since when the account was signed in on it.
  add column device_name text,
  add column signed_in_at timestamptz,
  -- When the last part was on its way. Without it, the download was broken off.
  add column finished_at timestamptz,
  alter column file_id drop not null,
  drop constraint file_views_file_id_fkey,
  add constraint file_views_file_id_fkey foreign key (file_id) references public.files (id) on delete set null;
-- Whether one from before was broken off is not known.
update public.file_views v set file_name = f.name, finished_at = v.viewed_at from public.files f where f.id = v.file_id;
create index file_views_time on public.file_views (viewed_at desc);
create index file_views_user on public.file_views (user_id, viewed_at desc);

create or replace function public.read_file_chunk(p_file_id uuid, p_idx int) returns text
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
  if not public.is_owner() then
    -- A download begins with the first part. When the app asks for that one again, because the answer was lost
    -- on its way, it is still the same download. One that leaves out the first part is in the list as well.
    insert into public.file_views (file_id, file_name, user_id, device_name, signed_in_at)
    select f.id, f.name, auth.uid(), d.device_name, d.signed_in_at
    from public.files f left join public.device_sessions d on d.user_id = auth.uid()
    where f.id = p_file_id and not exists (
      select 1 from public.file_views v
      where v.file_id = f.id and v.user_id = auth.uid() and v.signed_in_at is not distinct from d.signed_in_at
        and v.viewed_at > now() - case
          when p_idx > 0 then interval '1 day'
          when v.finished_at is null then interval '5 minutes'
          else interval '1 minute' end);
    if p_idx = (select f.chunk_count - 1 from public.files f where f.id = p_file_id) then
      update public.file_views set finished_at = now()
      where id = (
        select v.id from public.file_views v
        where v.file_id = p_file_id and v.user_id = auth.uid()
        order by v.viewed_at desc, v.id desc limit 1
      ) and finished_at is null;
    end if;
  end if;
  return translate(encode(v_data, 'base64'), E'\n', '');
end $$;

-- -----------------------------------------------------------------------------
-- Hidden files and folders
-- -----------------------------------------------------------------------------

alter table public.files add column is_hidden boolean not null default false;
alter table public.folders add column is_hidden boolean not null default false;

-- The folder itself, and the folders above it that share it: none above a hidden one.
create or replace function public.folder_and_ancestors(p_folder_id uuid) returns table (id uuid)
language sql stable security definer set search_path = '' as $$
  with recursive chain (id, parent_id, is_hidden, depth) as (
    select f.id, f.parent_id, f.is_hidden, 0 from public.folders f where f.id = p_folder_id
    union all
    select f.id, f.parent_id, f.is_hidden, c.depth + 1
    from public.folders f join chain c on f.id = c.parent_id
    where c.depth < 64 and not c.is_hidden
  )
  select chain.id from chain
$$;

create or replace function public.can_access_file(p_file_id uuid) returns boolean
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
             or (f.folder_id is not null and not f.is_hidden
                 and g.folder_id in (select a.id from public.folder_and_ancestors(f.folder_id) a)))
    )
  )
$$;

create function public.set_hidden(p_hidden boolean, p_folder_id uuid default null, p_file_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  if (p_folder_id is null) = (p_file_id is null) then
    raise exception 'invalid_target' using detail = 'Share either one file or one folder.';
  end if;
  if p_folder_id is not null then
    update public.folders set is_hidden = coalesce(p_hidden, false) where id = p_folder_id;
  else
    update public.files set is_hidden = coalesce(p_hidden, false) where id = p_file_id;
  end if;
  if not found then
    raise exception 'not_found' using detail = 'This file or folder does not exist.';
  end if;
  perform public.audit(case when p_hidden then 'file.hide' else 'file.show' end, coalesce(p_folder_id, p_file_id));
end $$;

-- Owner: who sees a file or a folder because a folder around it is shared with them. Also for a
-- hidden one, to know who would see it otherwise.
create function public.seen_through_folders(p_folder_id uuid default null, p_file_id uuid default null)
returns table (user_id uuid, name text, folder_id uuid, folder_name text, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_around uuid := case
    when p_file_id is not null then (select f.folder_id from public.files f where f.id = p_file_id)
    else (select f.parent_id from public.folders f where f.id = p_folder_id) end;
begin
  perform public.require_owner();
  return query
    select g.user_id, public.display_name(g.user_id), f.id, f.name, g.expires_at
    from public.file_grants g
    join public.folders f on f.id = g.folder_id
    join public.profiles p on p.id = g.user_id and p.is_active and 'files' = any (p.features)
    where g.folder_id in (select a.id from public.folder_and_ancestors(v_around) a)
      and (g.expires_at is null or g.expires_at > now())
    order by 2, f.name;
end $$;

-- As before, but a file can be hidden from the start, before anybody has seen it.
drop function public.create_file(text, text, bigint, int, uuid);
create function public.create_file(
  p_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_chunk_count int,
  p_folder_id uuid default null,
  p_hidden boolean default false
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
  insert into public.files (folder_id, name, mime_type, size_bytes, chunk_count, is_hidden)
  values (p_folder_id, trim(p_name), coalesce(nullif(trim(p_mime_type), ''), 'application/octet-stream'),
          p_size_bytes, p_chunk_count, coalesce(p_hidden, false))
  returning id into v_id;
  return v_id;
end $$;

-- =============================================================================
-- Who may call what
-- =============================================================================

revoke execute on function
  public.set_hidden(boolean, uuid, uuid),
  public.seen_through_folders(uuid, uuid),
  public.create_file(text, text, bigint, int, uuid, boolean)
from public, anon, authenticated;
grant execute on function
  public.set_hidden(boolean, uuid, uuid),
  public.seen_through_folders(uuid, uuid),
  public.create_file(text, text, bigint, int, uuid, boolean)
to authenticated, service_role;
