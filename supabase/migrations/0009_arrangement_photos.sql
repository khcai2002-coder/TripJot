begin;

-- A separate private bucket keeps the day gallery and proposal attachments
-- independent. The browser compresses before upload; Storage caps each object.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('arrangement-photos', 'arrangement-photos', false, 204800, array['image/jpeg', 'image/webp']::text[])
on conflict (id) do update set
  public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.arrangement_photos (
  id uuid primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  uploader_member_id uuid not null,
  item_id uuid references public.items(id) on delete cascade,
  proposal_id uuid,
  storage_path text not null unique,
  width integer not null check (width between 1 and 1600),
  height integer not null check (height between 1 and 1600),
  position integer not null check (position between 1 and 5),
  foreign key (group_id, uploader_member_id) references public.members (group_id, id) on delete cascade,
  foreign key (group_id, proposal_id) references public.proposals (group_id, id) on delete cascade,
  constraint arrangement_photo_one_target check (num_nonnulls(item_id, proposal_id) = 1),
  constraint arrangement_photo_canonical_path check (
    storage_path in (
      group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.jpg',
      group_id::text || '/' || uploader_member_id::text || '/' || id::text || '.webp'
    )
  ),
  unique (item_id, position),
  unique (proposal_id, position)
);
create index if not exists arrangement_photo_group_positions
  on public.arrangement_photos (group_id, position, id);
alter table public.arrangement_photos enable row level security;
-- No direct table calls are needed. All writes derive the target and uploader
-- from the same transaction that creates the arrangement.
revoke all on public.arrangement_photos from public, anon, authenticated;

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
    !~ ('^' || uuid_part || '/' || uuid_part || '/' || uuid_part || '[.](jpg|webp)$') then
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
revoke all on function tripmate_private.arrangement_photo_object_allowed(text, text) from public, anon, authenticated;
grant execute on function tripmate_private.arrangement_photo_object_allowed(text, text) to public;

drop policy if exists arrangement_photo_object_read on storage.objects;
create policy arrangement_photo_object_read on storage.objects for select to authenticated
  using (bucket_id = 'arrangement-photos' and tripmate_private.arrangement_photo_object_allowed(name, 'select'));
drop policy if exists arrangement_photo_object_read_guard on storage.objects;
create policy arrangement_photo_object_read_guard on storage.objects as restrictive for select to public
  using (bucket_id is distinct from 'arrangement-photos' or tripmate_private.arrangement_photo_object_allowed(name, 'select'));

drop policy if exists arrangement_photo_object_stage on storage.objects;
create policy arrangement_photo_object_stage on storage.objects for insert to authenticated
  with check (bucket_id = 'arrangement-photos' and tripmate_private.arrangement_photo_object_allowed(name, 'insert'));
drop policy if exists arrangement_photo_object_stage_guard on storage.objects;
create policy arrangement_photo_object_stage_guard on storage.objects as restrictive for insert to public
  with check (bucket_id is distinct from 'arrangement-photos' or tripmate_private.arrangement_photo_object_allowed(name, 'insert'));

drop policy if exists arrangement_photo_object_unstage on storage.objects;
create policy arrangement_photo_object_unstage on storage.objects for delete to authenticated
  using (bucket_id = 'arrangement-photos' and tripmate_private.arrangement_photo_object_allowed(name, 'delete'));
drop policy if exists arrangement_photo_object_unstage_guard on storage.objects;
create policy arrangement_photo_object_unstage_guard on storage.objects as restrictive for delete to public
  using (bucket_id is distinct from 'arrangement-photos' or tripmate_private.arrangement_photo_object_allowed(name, 'delete'));

drop policy if exists arrangement_photo_object_change_guard on storage.objects;
create policy arrangement_photo_object_change_guard on storage.objects as restrictive for update to public
  using (bucket_id is distinct from 'arrangement-photos')
  with check (bucket_id is distinct from 'arrangement-photos');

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
      or coalesce(attachment->>'extension', '') not in ('jpg', 'webp')
      or jsonb_typeof(attachment->'width') is distinct from 'number'
      or jsonb_typeof(attachment->'height') is distinct from 'number'
      or (attachment->>'width') collate "C" !~ '^[0-9]{1,4}$'
      or (attachment->>'height') collate "C" !~ '^[0-9]{1,4}$' then
      raise exception 'invalid photo metadata' using errcode = '22023';
    end if;
    photo_id := (attachment->>'id')::uuid;
    ext := attachment->>'extension';
    object_width := (attachment->>'width')::integer;
    object_height := (attachment->>'height')::integer;
    object_name := target_group::text || '/' || caller::text || '/' || photo_id::text || '.' || ext;
    if object_width not between 1 and 1600 or object_height not between 1 and 1600 then
      raise exception 'invalid photo dimensions' using errcode = '22023';
    end if;

    -- Derive the object path from the current member and require the actual
    -- Storage MIME type and size. The client cannot attach another member's file.
    perform 1 from storage.objects as o
      where o.bucket_id = 'arrangement-photos' and o.name = object_name
        and o.metadata->>'mimetype' = case ext when 'jpg' then 'image/jpeg' else 'image/webp' end
        and (case when o.metadata->>'size' collate "C" ~ '^[0-9]{1,6}$'
              then (o.metadata->>'size')::integer between 1 and 204800 else false end)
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

create or replace function public.read_arrangement_photos(target_group uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if tripmate_private.current_member(target_group) is null then
    raise exception 'group membership required' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'item_id', coalesce(d.id, i.id), 'proposal_id', a.proposal_id,
      'path', a.storage_path, 'width', a.width, 'height', a.height
    ) order by a.position, a.id)
    from public.arrangement_photos a
    left join public.items d on d.group_id = a.group_id and d.id = a.item_id and d.status = 'adopted'
    left join public.proposals p on p.group_id = a.group_id and p.id = a.proposal_id and p.status = 'adopted'
    left join public.items i on i.group_id = a.group_id and i.source_proposal_id = p.id and i.status = 'adopted'
    where a.group_id = target_group), '[]'::jsonb);
end;
$$;
revoke all on function public.discussion_add_with_photos(uuid, jsonb, jsonb),
  public.read_arrangement_photos(uuid) from public, anon, authenticated;
grant execute on function public.discussion_add_with_photos(uuid, jsonb, jsonb),
  public.read_arrangement_photos(uuid) to authenticated;

commit;
