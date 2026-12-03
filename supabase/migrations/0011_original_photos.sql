begin;

-- Only change the two existing private photo buckets. Their access policies
-- still use the same group and uploader checks, including for the new formats.
update storage.buckets set file_size_limit = 20971520,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif']::text[]
  where id in ('trip-photos','arrangement-photos');

alter table public.photos
  drop constraint if exists photos_width_check,
  drop constraint if exists photos_height_check,
  drop constraint if exists photos_original_pixel_limit,
  drop constraint if exists photos_canonical_path;
alter table public.photos
  add constraint photos_width_check check (width between 1 and 12000),
  add constraint photos_height_check check (height between 1 and 12000),
  add constraint photos_original_pixel_limit check (width::bigint * height <= 48000000),
  add constraint photos_canonical_path check (
    storage_path in (group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.jpg', group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.jpeg', group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.webp', group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.png', group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.gif')
  );

alter table public.arrangement_photos
  drop constraint if exists arrangement_photos_width_check,
  drop constraint if exists arrangement_photos_height_check,
  drop constraint if exists arrangement_photos_original_pixel_limit,
  drop constraint if exists arrangement_photo_canonical_path;
alter table public.arrangement_photos
  add constraint arrangement_photos_width_check check (width between 1 and 12000),
  add constraint arrangement_photos_height_check check (height between 1 and 12000),
  add constraint arrangement_photos_original_pixel_limit check (width::bigint * height <= 48000000),
  add constraint arrangement_photo_canonical_path check (
    storage_path in (group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.jpg', group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.webp', group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.png', group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.gif')
  );

create or replace function tripmate_private.can_publish_trip_photo(
  target_group uuid, target_day date, target_uploader uuid, target_photo uuid, object_name text
) returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare
  object_prefix text := target_group::text || '/' || target_uploader::text || '/' || target_photo::text;
begin
  if target_day is null or object_prefix is null or object_name is null
    or object_name not in (object_prefix || '.jpg', object_prefix || '.jpeg', object_prefix || '.webp', object_prefix || '.png', object_prefix || '.gif')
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
    !~ ('^' || uuid_part || '/' || uuid_part || '/' || uuid_part || '[.](jpg|jpeg|webp|png|gif)$') then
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

create or replace function tripmate_private.arrangement_photo_object_allowed(object_name text, operation text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  uuid_part constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  target_group uuid;
  target_uploader uuid;
  caller uuid;
  attached boolean;
begin
  if object_name is null or object_name collate "C"
    !~ ('^' || uuid_part || '/' || uuid_part || '/' || uuid_part || '[.](jpg|webp|png|gif)$') then
    return false;
  end if;
  target_group := split_part(object_name, '/', 1)::uuid;
  target_uploader := split_part(object_name, '/', 2)::uuid;
  caller := tripmate_private.current_member(target_group);
  if caller is null then return false; end if;

  if operation = 'insert' then
    return caller = target_uploader and exists (
      select 1 from public.groups as g where g.id = target_group and g.status = 'confirmed'
    );
  end if;
  select exists (select 1 from public.arrangement_photos as a where a.storage_path = object_name) into attached;
  if operation = 'select' then return attached or caller = target_uploader; end if;
  -- The uploader can remove staged uploads after a definite failure. A
  -- published object cannot be overwritten or deleted by a direct client.
  if operation = 'delete' then return not attached and caller = target_uploader; end if;
  return false;
end;
$$;

create or replace function public.discussion_add_with_photos(target_group uuid, entry jsonb, attachments jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  with_vote boolean := coalesce((entry->>'as_proposal')::boolean, false);
  created_id uuid;
  attachment jsonb;
  photo_id uuid;
  ext text;
  object_name text;
  object_width integer;
  object_height integer;
  ordinal integer := 0;
begin
  if entry->'arrangement' is distinct from 'true'::jsonb or jsonb_typeof(attachments) is distinct from 'array' then
    raise exception 'invalid photo arrangement' using errcode = '22023';
  end if;
  if jsonb_array_length(attachments) not between 1 and 5 then
    raise exception 'invalid photo count' using errcode = '22023';
  end if;

  created_id := public.discussion_add(target_group, entry);
  for attachment in select value from jsonb_array_elements(attachments) loop
    if jsonb_typeof(attachment) is distinct from 'object'
      or jsonb_typeof(attachment->'id') is distinct from 'string'
      or (attachment->>'id') collate "C" !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(attachment->>'extension', '') not in ('jpg', 'webp', 'png', 'gif')
      or jsonb_typeof(attachment->'width') is distinct from 'number'
      or jsonb_typeof(attachment->'height') is distinct from 'number'
      or (attachment->>'width') collate "C" !~ '^[0-9]{1,5}$'
      or (attachment->>'height') collate "C" !~ '^[0-9]{1,5}$' then
      raise exception 'invalid photo metadata' using errcode = '22023';
    end if;
    photo_id := (attachment->>'id')::uuid;
    ext := attachment->>'extension';
    object_width := (attachment->>'width')::integer;
    object_height := (attachment->>'height')::integer;
    object_name := target_group::text || '/' || caller::text || '/' || photo_id::text || '.' || ext;
    if object_width not between 1 and 12000 or object_height not between 1 and 12000
      or object_width::bigint * object_height > 48000000 then
      raise exception 'invalid photo dimensions' using errcode = '22023';
    end if;

    -- Derive the object path from the current member and require the actual
    -- Storage MIME type and size. The client cannot attach another member's file.
    perform 1 from storage.objects as o
      where o.bucket_id = 'arrangement-photos' and o.name = object_name
        and o.metadata->>'mimetype' = case ext when 'jpg' then 'image/jpeg' when 'webp' then 'image/webp'
          when 'png' then 'image/png' when 'gif' then 'image/gif' end
        and (case when o.metadata->>'size' collate "C" ~ '^[0-9]{1,8}$'
              then (o.metadata->>'size')::integer between 1 and 20971520 else false end)
      for key share of o;
    if not found then raise exception 'missing staged photo' using errcode = '22023'; end if;

    ordinal := ordinal + 1;
    insert into public.arrangement_photos (id, group_id, uploader_member_id, item_id, proposal_id,
      storage_path, width, height, position) values (
      photo_id, target_group, caller, case when not with_vote then created_id end,
      case when with_vote then created_id end, object_name, object_width, object_height, ordinal
    );
  end loop;
  return created_id;
end;
$$;

commit;
