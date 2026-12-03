begin;

-- Retain legacy columns for old readers. One new row per item/member keeps
-- later checks independent and scoped to the item's own group.
create unique index if not exists checklist_items_group_item_key
  on public.checklist_items (group_id, id);

create table if not exists public.checklist_member_ticks (
  group_id uuid not null,
  item_id uuid not null,
  member_id uuid not null,
  ticked_at timestamptz not null default clock_timestamp(),
  primary key (group_id, item_id, member_id),
  foreign key (group_id, item_id) references public.checklist_items (group_id, id) on delete cascade,
  foreign key (group_id, member_id) references public.members (group_id, id) on delete cascade
);
create index if not exists checklist_member_ticks_by_member
  on public.checklist_member_ticks (group_id, member_id);
alter table public.checklist_member_ticks enable row level security;
revoke all on public.checklist_member_ticks from public, anon, authenticated;
grant select on public.checklist_member_ticks to authenticated;
drop policy if exists checklist_member_ticks_read on public.checklist_member_ticks;
create policy checklist_member_ticks_read on public.checklist_member_ticks for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

insert into public.checklist_member_ticks (group_id, item_id, member_id, ticked_at)
select group_id, id, ticked_by, ticked_at from public.checklist_items
where ticked_by is not null
on conflict (group_id, item_id, member_id) do nothing;

create or replace function public.checklist_tick(target_group uuid, target_item uuid, ticked boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  first_ticker uuid;
  first_time timestamptz;
begin
  perform 1 from public.checklist_items where group_id = target_group and id = target_item for update;
  if not found then raise exception 'checklist entry not found' using errcode = '22023'; end if;
  if ticked is null then raise exception 'tick state required' using errcode = '22023'; end if;

  if ticked then
    insert into public.checklist_member_ticks (group_id, item_id, member_id)
      values (target_group, target_item, caller) on conflict (group_id, item_id, member_id) do nothing;
  else
    delete from public.checklist_member_ticks
      where group_id = target_group and item_id = target_item and member_id = caller;
    if not found and exists (select 1 from public.checklist_member_ticks
      where group_id = target_group and item_id = target_item) then
      raise exception 'only the ticker can untick their own entry' using errcode = '42501';
    end if;
  end if;

  select member_id, ticked_at into first_ticker, first_time from public.checklist_member_ticks
    where group_id = target_group and item_id = target_item order by ticked_at, member_id limit 1;
  update public.checklist_items set ticked_by = first_ticker, ticked_at = first_time
    where group_id = target_group and id = target_item;
end;
$$;

create or replace function public.discussion_read(target_group uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  proposal uuid;
begin
  perform tripmate_private.lock_discussion_member(target_group);
  for proposal in select p.id from public.proposals as p where p.group_id = target_group
      and p.item_type is not null and p.status = 'open' order by p.deadline_at, p.id loop
    perform tripmate_private.evaluate_discussion_proposal(target_group, proposal);
  end loop;

  return jsonb_build_object(
    'proposals', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id) from (
      select p.id, p.item_type as type, p.title, p.body, p.day_date, p.item_time as time,
        p.cost_estimate, p.currency, p.member_id as created_by, p.created_at, p.deadline_at, p.status, p.as_proposal, p.lat, p.lng, p.place_label, p.sort_order
      from public.proposals as p where p.group_id = target_group and p.item_type is not null
    ) as p), '[]'::jsonb),
    'votes', coalesce((select jsonb_agg(to_jsonb(v) order by v.proposal_id, v.member_id) from (
      select v.proposal_id, v.member_id, v.choice from public.votes as v
      join public.proposals as p on p.group_id = v.group_id and p.id = v.proposal_id
      where v.group_id = target_group and p.item_type is not null
    ) as v), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at, c.id) from (
      select c.id, c.proposal_id, c.member_id, c.body, c.created_at
      from public.comments as c where c.group_id = target_group
    ) as c), '[]'::jsonb),
    'checklist', coalesce((select jsonb_agg(to_jsonb(c) - 'created_at' order by c.created_at, c.id) from (
      select c.id, c.text, c.created_by, c.created_at, c.ticked_by, c.ticked_at,
        coalesce((select jsonb_agg(mt.member_id order by mt.ticked_at, mt.member_id)
          from public.checklist_member_ticks as mt where mt.group_id = c.group_id and mt.item_id = c.id),
          '[]'::jsonb) as ticked_members
      from public.checklist_items as c where c.group_id = target_group
    ) as c), '[]'::jsonb),
    'budget', coalesce((select jsonb_agg(to_jsonb(b) - 'created_at' order by b.created_at, b.id) from (
      select i.id, i.title, i.cost_estimate as amount, i.currency, i.created_at,
        case i.meta->>'category'
          when 'flight' then 'flight' when 'flights' then 'flight'
          when 'stay' then 'stay' when 'stayCost' then 'stay'
          when 'food' then 'food' when 'play' then 'play' when 'fun' then 'play'
          else 'other'
        end as category
      from public.items as i where i.group_id = target_group and i.type = 'budget' and i.status = 'adopted'
        and i.source_proposal_id is null and i.cost_estimate is not null and i.currency is not null
    ) as b), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_jsonb(i) - 'created_at' order by i.created_at, i.id) from (
      select i.id, i.type, i.title, i.body, i.day_date, i.item_time as time, i.cost_estimate,
        i.currency, i.meta, i.created_at, i.lat, i.lng, i.place_label,
        coalesce(p.sort_order, i.sort_order) as sort_order
      from public.items as i
      left join public.proposals as p on p.group_id = i.group_id and p.id = i.source_proposal_id
      where i.group_id = target_group and i.type <> 'budget' and i.status = 'adopted'
    ) as i), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.checklist_tick(uuid, uuid, boolean), public.discussion_read(uuid) from public, anon, authenticated;
grant execute on function public.checklist_tick(uuid, uuid, boolean), public.discussion_read(uuid) to authenticated;

commit;
