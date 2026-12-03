begin;

-- The app targets about 200 KB per compressed image. Storage independently
-- caps object size and accepts only the image types the app produces.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('trip-photos', 'trip-photos', false, 1000000, array['image/jpeg', 'image/webp']::text[])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.photos (
  id uuid primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  day_date date not null,
  uploader_member_id uuid not null,
  storage_path text not null unique,
  width integer not null check (width between 1 and 1600),
  height integer not null check (height between 1 and 1600),
  created_at timestamptz not null default now(),
  foreign key (group_id, uploader_member_id) references public.members (group_id, id) on delete cascade,
  constraint photos_canonical_path check (
    storage_path in (
      group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.jpg',
      group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.jpeg',
      group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.webp'
    )
  )
);

create index if not exists photos_group_day_created on public.photos (group_id, day_date, created_at, id);
create index if not exists photos_by_uploader on public.photos (group_id, uploader_member_id);

alter table public.photos enable row level security;
revoke all on public.photos from public, anon, authenticated;
grant select, delete on public.photos to authenticated;
grant insert (id, group_id, day_date, uploader_member_id, storage_path, width, height)
  on public.photos to authenticated;

-- For deletion, the original uploader or the creator must still belong to
-- this group. The creator can clean up an orphaned Storage object as well.
create or replace function tripmate_private.can_delete_trip_photo(target_group uuid, target_uploader uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.groups as g
    join public.members as m on m.group_id = g.id and m.user_id = (select auth.uid())
    where g.id = target_group and (m.id = target_uploader or m.id = g.creator_member_id)
  )
$$;

-- Metadata uses the uploaded object's actual canonical path, not a URL or
-- a filename provided by another group. Lock the confirmed plan while
-- validating that the day is within its date range (inclusive).
create or replace function tripmate_private.can_publish_trip_photo(
  target_group uuid, target_day date, target_uploader uuid, target_photo uuid, object_name text
) returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare
  object_prefix text := target_group::text || '/' || target_uploader::text || '/' || target_photo::text;
begin
  if target_day is null or object_prefix is null or object_name is null
    or object_name not in (object_prefix || '.jpg', object_prefix || '.jpeg', object_prefix || '.webp')
    or tripmate_private.current_member(target_group) is distinct from target_uploader then
    return false;
  end if;

  perform 1 from public.groups as g
    join public.proposals as p on p.group_id = g.id and p.id = g.confirmed_proposal_id
    where g.id = target_group and g.status = 'confirmed' and target_day between p.start_date and p.end_date
    for no key update of g;
  if not found or tripmate_private.current_member(target_group) is distinct from target_uploader then
    return false;
  end if;

  return exists (
    select 1 from storage.objects as o where o.bucket_id = 'trip-photos' and o.name = object_name
  );
end;
$$;

-- Validate the entire name before casting any segment. Only the private
-- bucket policies call this helper; another group's UUID never grants access.
create or replace function tripmate_private.trip_photo_object_allowed(object_name text, operation text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  uuid_part constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  target_group uuid;
  target_uploader uuid;
  caller uuid;
begin
  if object_name is null or object_name collate "C"
    !~ ('^' || uuid_part || '/' || uuid_part || '/' || uuid_part || '[.](jpg|jpeg|webp)$') then
    return false;
  end if;

  target_group := split_part(object_name, '/', 1)::uuid;
  target_uploader := split_part(object_name, '/', 2)::uuid;
  caller := tripmate_private.current_member(target_group);
  if caller is null then return false; end if;

  if operation = 'select' then return true; end if;
  if operation = 'delete' then return tripmate_private.can_delete_trip_photo(target_group, target_uploader); end if;
  if operation = 'insert' then
    return caller = target_uploader and exists (
      select 1 from public.groups as g
      join public.proposals as p on p.group_id = g.id and p.id = g.confirmed_proposal_id
      where g.id = target_group and g.status = 'confirmed'
        and p.start_date is not null and p.end_date is not null
    );
  end if;
  return false;
end;
$$;

revoke all on function tripmate_private.can_delete_trip_photo(uuid, uuid),
  tripmate_private.can_publish_trip_photo(uuid, date, uuid, uuid, text),
  tripmate_private.trip_photo_object_allowed(text, text) from public, anon, authenticated;
grant execute on function tripmate_private.can_delete_trip_photo(uuid, uuid),
  tripmate_private.can_publish_trip_photo(uuid, date, uuid, uuid, text) to authenticated;
-- Only policy evaluation needs execution; tripmate_private still has no
-- public schema usage. This guard must also work for unauthenticated requests.
grant execute on function tripmate_private.trip_photo_object_allowed(text, text) to public;

drop policy if exists photos_read on public.photos;
create policy photos_read on public.photos for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

drop policy if exists photos_add on public.photos;
create policy photos_add on public.photos for insert to authenticated
  with check (tripmate_private.can_publish_trip_photo(group_id, day_date, uploader_member_id, id, storage_path));

drop policy if exists photos_remove on public.photos;
create policy photos_remove on public.photos for delete to authenticated
  using (tripmate_private.can_delete_trip_photo(group_id, uploader_member_id));

-- Supabase Storage manages the objects table and its grants. Add only
-- bucket-specific policies. The restrictive guards prevent a permissive
-- policy from a different feature accidentally exposing trip photos.
drop policy if exists trip_photos_object_read on storage.objects;
create policy trip_photos_object_read on storage.objects for select to authenticated
  using (bucket_id = 'trip-photos' and tripmate_private.trip_photo_object_allowed(name, 'select'));
drop policy if exists trip_photos_object_read_guard on storage.objects;
create policy trip_photos_object_read_guard on storage.objects as restrictive for select to public
  using (bucket_id is distinct from 'trip-photos' or tripmate_private.trip_photo_object_allowed(name, 'select'));

drop policy if exists trip_photos_object_add on storage.objects;
create policy trip_photos_object_add on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-photos' and tripmate_private.trip_photo_object_allowed(name, 'insert'));
drop policy if exists trip_photos_object_add_guard on storage.objects;
create policy trip_photos_object_add_guard on storage.objects as restrictive for insert to public
  with check (bucket_id is distinct from 'trip-photos' or tripmate_private.trip_photo_object_allowed(name, 'insert'));

drop policy if exists trip_photos_object_remove on storage.objects;
create policy trip_photos_object_remove on storage.objects for delete to authenticated
  using (bucket_id = 'trip-photos' and tripmate_private.trip_photo_object_allowed(name, 'delete'));
drop policy if exists trip_photos_object_remove_guard on storage.objects;
create policy trip_photos_object_remove_guard on storage.objects as restrictive for delete to public
  using (bucket_id is distinct from 'trip-photos' or tripmate_private.trip_photo_object_allowed(name, 'delete'));

-- Reject upserts/overwrites, renames and moves into or out of this bucket,
-- without changing UPDATE behavior for objects in any other bucket.
drop policy if exists trip_photos_object_change_guard on storage.objects;
create policy trip_photos_object_change_guard on storage.objects as restrictive for update to public
  using (bucket_id is distinct from 'trip-photos')
  with check (bucket_id is distinct from 'trip-photos');

commit;
