begin;

-- Keep the title on the existing group row so all group lists, shared links
-- and history use the same name. Neither the group ID nor invite code changes.
create or replace function public.rename_group(target_group uuid, new_title text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  clean_title text := btrim(new_title);
begin
  if not exists (
    select 1 from public.groups g where g.id = target_group and g.creator_member_id = caller
  ) then
    raise exception 'only the group creator can rename the group' using errcode = '42501';
  end if;
  if clean_title is null or char_length(clean_title) not between 1 and 100 then
    raise exception 'group title must contain 1 to 100 characters' using errcode = '22023';
  end if;
  update public.groups g set title = clean_title where g.id = target_group;
  return clean_title;
end;
$$;

-- One reminder per checklist item and author, independent of checklist ticks.
-- The composite references prevent cross-group items or authors being linked.
create table if not exists public.checklist_reminders (
  group_id uuid not null,
  checklist_item_id uuid not null,
  owner_member_id uuid not null,
  remind_at timestamptz not null check (isfinite(remind_at)),
  audience text not null,
  primary key (group_id, checklist_item_id, owner_member_id),
  foreign key (group_id, checklist_item_id) references public.checklist_items (group_id, id) on delete cascade,
  foreign key (group_id, owner_member_id) references public.members (group_id, id) on delete cascade
);
-- Preserve reminders made in the initial all/self notebook preview.
alter table public.checklist_reminders
  add column if not exists recipient_member_ids uuid[] not null default '{}';
alter table public.checklist_reminders
  drop constraint if exists checklist_reminders_audience_check,
  drop constraint if exists checklist_reminders_recipient_check;
alter table public.checklist_reminders
  add constraint checklist_reminders_audience_check check (audience in ('self', 'all', 'members')),
  add constraint checklist_reminders_recipient_check check (
    (audience = 'members') = (cardinality(recipient_member_ids) > 0)
    and array_position(recipient_member_ids, null::uuid) is null
  );

create index if not exists checklist_reminders_by_owner
  on public.checklist_reminders (group_id, owner_member_id);
alter table public.checklist_reminders enable row level security;
revoke all on public.checklist_reminders from public, anon, authenticated;
grant select on public.checklist_reminders to authenticated;
drop policy if exists checklist_reminders_read on public.checklist_reminders;
create policy checklist_reminders_read on public.checklist_reminders for select to authenticated
  using (
    tripmate_private.current_member(group_id) is not null
    and (
      audience = 'all' or owner_member_id = tripmate_private.current_member(group_id)
      or (audience = 'members' and tripmate_private.current_member(group_id) = any(recipient_member_ids))
    )
  );

-- Drop the preview's old overload to keep four-argument calls unambiguous.
drop function if exists public.set_checklist_reminder(uuid, uuid, timestamptz, text);
create or replace function public.set_checklist_reminder(
  target_group uuid, target_item uuid, remind_at timestamptz, audience text, target_members uuid[] default '{}'
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  recipients uuid[] := '{}';
begin
  if not exists (
    select 1 from public.checklist_items c where c.group_id = target_group and c.id = target_item
  ) then
    raise exception 'checklist item not found' using errcode = '22023';
  end if;
  if remind_at is null then
    delete from public.checklist_reminders r where r.group_id = target_group
      and r.checklist_item_id = target_item and r.owner_member_id = caller;
    return;
  end if;
  if not isfinite(remind_at) or audience is null or audience not in ('self', 'all', 'members') then
    raise exception 'invalid reminder date or audience' using errcode = '22023';
  end if;
  if audience = 'members' then
    if coalesce(cardinality(target_members), 0) = 0 or exists (
      select 1 from unnest(target_members) as selected(id)
      where not exists (
        select 1 from public.members m where m.group_id = target_group and m.id = selected.id
      )
    ) then
      raise exception 'select at least one valid member of this group' using errcode = '22023';
    end if;
    select array_agg(distinct selected.id order by selected.id) into recipients
      from unnest(target_members) as selected(id);
  elsif coalesce(cardinality(target_members), 0) <> 0 then
    raise exception 'only member reminders can specify recipients' using errcode = '22023';
  end if;
  insert into public.checklist_reminders (
    group_id, checklist_item_id, owner_member_id, remind_at, audience, recipient_member_ids
  ) values (target_group, target_item, caller, remind_at, audience, recipients)
    on conflict (group_id, checklist_item_id, owner_member_id)
    do update set remind_at = excluded.remind_at, audience = excluded.audience,
      recipient_member_ids = excluded.recipient_member_ids;
end;
$$;

-- Security invoker intentionally uses the same policy as direct SELECT, so the
-- two read paths cannot drift. A nonmember sees no rows.
-- The preview's return type lacked the recipient list.
drop function if exists public.read_checklist_reminders(uuid);
create function public.read_checklist_reminders(target_group uuid)
returns table (
  checklist_item_id uuid, remind_at timestamptz, audience text, owner_member_id uuid, recipient_member_ids uuid[]
)
language sql stable security invoker set search_path = ''
as $$
  select r.checklist_item_id, r.remind_at, r.audience, r.owner_member_id, r.recipient_member_ids
    from public.checklist_reminders r where r.group_id = target_group
    order by r.remind_at, r.checklist_item_id, r.owner_member_id
$$;

revoke all on function public.rename_group(uuid, text),
  public.set_checklist_reminder(uuid, uuid, timestamptz, text, uuid[]),
  public.read_checklist_reminders(uuid) from public, anon, authenticated;
grant execute on function public.rename_group(uuid, text),
  public.set_checklist_reminder(uuid, uuid, timestamptz, text, uuid[]),
  public.read_checklist_reminders(uuid) to authenticated;

commit;
