-- Item photos get a small version for lists: a few kilobytes per item instead of
-- the whole photo. The app makes it together with the photo.
alter table public.item_photos
  add column thumb_base64 text check (length(thumb_base64) <= 60000);

create or replace function public.storage_usage() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_owner();
  return jsonb_build_object(
    'database_bytes', pg_catalog.pg_database_size(current_database()),
    'file_bytes', (select coalesce(sum(size_bytes), 0) from public.files where is_complete),
    'file_count', (select count(*) from public.files where is_complete),
    'photo_bytes', (
      select coalesce(sum(length(data_base64) + coalesce(length(thumb_base64), 0)), 0) from public.item_photos));
end $$;
