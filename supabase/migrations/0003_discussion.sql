begin;

-- A NULL item_type distinguishes the original destination proposals. Their
-- author is still member_id; the discussion API exposes it as created_by.
alter table public.proposals
  add column if not exists item_type text,
  add column if not exists title text,
  add column if not exists body text,
  add column if not exists day_date date,
  add column if not exists item_time time,
  add column if not exists cost_estimate numeric,
  add column if not exists currency text,
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists deadline_at timestamptz,
  add column if not exists status text,
  add column if not exists as_proposal boolean not null default false;

alter table public.proposals
  drop constraint if exists proposals_discussion_shape,
  add constraint proposals_discussion_shape check (
    (item_type is null and title is null and body is null and day_date is null
      and item_time is null and cost_estimate is null and currency is null
      and lat is null and lng is null and deadline_at is null and status is null
      and not as_proposal)
    or (item_type is not null
      and item_type in ('stay', 'transport', 'see', 'eat', 'book', 'place', 'timeline', 'budget_note')
      and country_code is null and start_date is null and end_date is null
      and title is not null and char_length(btrim(title)) between 1 and 100
      and (body is null or char_length(body) <= 2000)
      and (item_type = 'timeline' or item_time is null)
      and (cost_estimate is null or (cost_estimate >= 0 and cost_estimate < 1000000000))
      and (currency is null or currency ~ '^[A-Z]{3}$')
      and (lat is null or lat between -90 and 90)
      and (lng is null or lng between -180 and 180)
      and deadline_at is not null and deadline_at = created_at + interval '24 hours'
      and status is not null and status in ('open', 'adopted', 'rejected')
      and as_proposal)
  );

create index if not exists proposals_discussion_open
  on public.proposals (group_id, deadline_at, id) where item_type is not null and status = 'open';

alter table public.items
  add column if not exists item_time time,
  add column if not exists lat double precision,
  add column if not exists lng double precision,
  add column if not exists source_proposal_id uuid,
  add column if not exists as_proposal boolean not null default false;

alter table public.items
  drop constraint if exists items_type_check,
  drop constraint if exists items_discussion_source,
  drop constraint if exists items_discussion_time,
  drop constraint if exists items_discussion_coordinates,
  add constraint items_type_check check (
    type in ('stay', 'transport', 'budget', 'see', 'eat', 'book', 'place', 'timeline', 'budget_note')
  ),
  add constraint items_discussion_source foreign key (group_id, source_proposal_id)
    references public.proposals (group_id, id) on delete cascade,
  add constraint items_discussion_time check (type = 'timeline' or item_time is null),
  add constraint items_discussion_coordinates check (
    (lat is null or lat between -90 and 90) and (lng is null or lng between -180 and 180)
  );

create unique index if not exists items_one_per_discussion_proposal
  on public.items (source_proposal_id);

-- Preserve the original vote modes; only the dedicated RPC can cast item
-- votes. The legacy policies keep the existing trip planning restrictions.
alter table public.votes
  drop constraint if exists votes_choice_check,
  add constraint votes_choice_check check (choice in ('yes', 'maybe', 'no', 'adopt', 'reject'));

drop policy if exists votes_add on public.votes;
create policy votes_add on public.votes for insert to authenticated
  with check (
    choice in ('yes', 'maybe', 'no')
    and tripmate_private.planning_group(group_id)
    and member_id = tripmate_private.current_member(group_id)
    and exists (select 1 from public.proposals as p
      where p.group_id = votes.group_id and p.id = votes.proposal_id and p.item_type is null)
  );

drop policy if exists votes_change on public.votes;
create policy votes_change on public.votes for update to authenticated
  using (
    exists (select 1 from public.groups as g where g.id = votes.group_id and g.status = 'planning')
    and member_id = tripmate_private.current_member(group_id)
    and exists (select 1 from public.proposals as p
      where p.group_id = votes.group_id and p.id = votes.proposal_id and p.item_type is null)
  )
  with check (
    choice in ('yes', 'maybe', 'no')
    and tripmate_private.planning_group(group_id)
    and member_id = tripmate_private.current_member(group_id)
    and exists (select 1 from public.proposals as p
      where p.group_id = votes.group_id and p.id = votes.proposal_id and p.item_type is null)
  );

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  proposal_id uuid not null,
  member_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000 and char_length(body) <= 2000),
  created_at timestamptz not null default now(),
  foreign key (group_id, proposal_id) references public.proposals (group_id, id) on delete cascade,
  foreign key (group_id, member_id) references public.members (group_id, id) on delete cascade
);

create index if not exists comments_by_proposal on public.comments (group_id, proposal_id, created_at, id);
alter table public.comments enable row level security;
revoke all on public.comments from public, anon, authenticated;
grant select, delete on public.comments to authenticated;
grant insert (group_id, proposal_id, member_id, body) on public.comments to authenticated;

drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

drop policy if exists comments_add on public.comments;
create policy comments_add on public.comments for insert to authenticated
  with check (
    member_id = tripmate_private.current_member(group_id)
    and exists (select 1 from public.proposals as p
      where p.group_id = comments.group_id and p.id = comments.proposal_id and p.item_type is not null)
  );

drop policy if exists comments_remove on public.comments;
create policy comments_remove on public.comments for delete to authenticated
  using (member_id = tripmate_private.current_member(group_id));

create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 200 and char_length(text) <= 200),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  ticked_by uuid,
  ticked_at timestamptz,
  foreign key (group_id, created_by) references public.members (group_id, id) on delete cascade,
  foreign key (group_id, ticked_by) references public.members (group_id, id) on delete set null (ticked_by),
  check ((ticked_by is null) = (ticked_at is null))
);

-- If a member is removed, their ticker FK clears the timestamp with the ID.
create or replace function tripmate_private.clear_checklist_tick_time() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.ticked_by is null then new.ticked_at := null; end if;
  return new;
end;
$$;

revoke all on function tripmate_private.clear_checklist_tick_time() from public, anon, authenticated;
drop trigger if exists checklist_clear_tick_time on public.checklist_items;
create trigger checklist_clear_tick_time before update of ticked_by on public.checklist_items
  for each row execute function tripmate_private.clear_checklist_tick_time();

create index if not exists checklist_by_group on public.checklist_items (group_id, created_at, id);
alter table public.checklist_items enable row level security;
revoke all on public.checklist_items from public, anon, authenticated;
grant select on public.checklist_items to authenticated;

drop policy if exists checklist_read on public.checklist_items;
create policy checklist_read on public.checklist_items for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

-- A group lock serializes discussion writes/evaluation with join/reclaim, and
-- the second membership check prevents a waiting session using a reclaimed ID.
create or replace function tripmate_private.lock_discussion_member(target_group uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  caller_member uuid;
begin
  if tripmate_private.current_member(target_group) is null then
    raise exception 'group membership required' using errcode = '42501';
  end if;
  perform 1 from public.groups where id = target_group for update;
  caller_member := tripmate_private.current_member(target_group);
  if caller_member is null then raise exception 'group membership required' using errcode = '42501'; end if;
  return caller_member;
end;
$$;

revoke all on function tripmate_private.lock_discussion_member(uuid) from public, anon, authenticated;

-- All call sites first lock/check the group. A second, per-proposal lock
-- preserves one transition; the unique source makes item insertion idempotent.
create or replace function tripmate_private.evaluate_discussion_proposal(target_group uuid, target_proposal uuid)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare
  candidate public.proposals%rowtype;
  member_count bigint;
  adoption_count bigint;
  rejection_count bigint;
  result text;
begin
  select * into candidate from public.proposals as p
    where p.group_id = target_group and p.id = target_proposal and p.item_type is not null for update;
  if not found then raise exception 'item proposal not found' using errcode = '22023'; end if;
  if candidate.status <> 'open' then return candidate.status; end if;

  select count(*) into member_count from public.members as m where m.group_id = target_group;
  select count(*) filter (where v.choice = 'adopt'), count(*) filter (where v.choice = 'reject')
    into adoption_count, rejection_count
    from public.votes as v where v.group_id = target_group and v.proposal_id = target_proposal;

  if clock_timestamp() >= candidate.deadline_at then
    result := case when 2 * adoption_count > member_count then 'adopted' else 'rejected' end;
  elsif 2 * adoption_count > member_count then
    result := 'adopted';
  elsif 2 * rejection_count >= member_count then
    result := 'rejected';
  else
    return 'open';
  end if;

  update public.proposals set status = result where id = candidate.id;
  if result = 'adopted' then
    insert into public.items (
      group_id, type, title, body, day_date, item_time, cost_estimate, currency, lat, lng,
      status, created_by, source_proposal_id, as_proposal
    ) values (
      candidate.group_id, candidate.item_type, candidate.title, candidate.body, candidate.day_date,
      candidate.item_time, candidate.cost_estimate, candidate.currency, candidate.lat, candidate.lng,
      'adopted', candidate.member_id, candidate.id, true
    ) on conflict (source_proposal_id) do nothing;
  end if;
  return result;
end;
$$;

revoke all on function tripmate_private.evaluate_discussion_proposal(uuid, uuid) from public, anon, authenticated;

create or replace function public.discussion_add(target_group uuid, entry jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  entry_type text := entry->>'type';
  entry_title text := entry->>'title';
  entry_body text := nullif(entry->>'body', '');
  entry_date date := nullif(entry->>'day_date', '')::date;
  entry_time time := nullif(entry->>'time', '')::time;
  entry_cost numeric := nullif(entry->>'cost_estimate', '')::numeric;
  entry_currency text := nullif(upper(btrim(entry->>'currency')), '');
  with_vote boolean := coalesce((entry->>'as_proposal')::boolean, false);
  starts timestamptz := clock_timestamp();
  new_id uuid;
begin
  if entry_type is null or entry_type not in ('stay', 'transport', 'see', 'eat', 'book', 'place', 'timeline', 'budget_note')
    or entry_title is null or char_length(btrim(entry_title)) not between 1 and 100
    or char_length(entry_title) > 100 or char_length(entry_body) > 2000
    or (entry_type <> 'timeline' and entry_time is not null)
    or (entry_cost is not null and not (entry_cost >= 0 and entry_cost < 1000000000))
    or (entry_currency is not null and entry_currency !~ '^[A-Z]{3}$') then
    raise exception 'invalid itinerary entry' using errcode = '22023';
  end if;

  if entry_type = 'timeline' and not with_vote then
    insert into public.items (
      group_id, type, title, body, day_date, item_time, cost_estimate, currency, status, created_by, created_at
    ) values (
      target_group, entry_type, entry_title, entry_body, entry_date, entry_time, entry_cost,
      entry_currency, 'adopted', caller, starts
    ) returning id into new_id;
  else
    insert into public.proposals (
      group_id, member_id, item_type, title, body, day_date, item_time, cost_estimate, currency,
      created_at, deadline_at, status, as_proposal
    ) values (
      target_group, caller, entry_type, entry_title, entry_body, entry_date, entry_time, entry_cost,
      entry_currency, starts, starts + interval '24 hours', 'open', true
    ) returning id into new_id;
  end if;
  return new_id;
end;
$$;

create or replace function public.discussion_vote(target_group uuid, target_proposal uuid, vote_choice text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
begin
  if vote_choice is null or vote_choice not in ('adopt', 'reject') then
    raise exception 'invalid discussion vote' using errcode = '22023';
  end if;
  if tripmate_private.evaluate_discussion_proposal(target_group, target_proposal) <> 'open' then
    -- Returning rather than raising preserves the deadline transition.
    return 'closed';
  end if;
  insert into public.votes (group_id, proposal_id, member_id, choice)
    select target_group, target_proposal, caller, vote_choice
    from public.proposals as p where p.id = target_proposal and p.group_id = target_group
      and p.deadline_at > clock_timestamp()
    on conflict (group_id, proposal_id, member_id) do update set choice = excluded.choice;
  if not found then
    perform tripmate_private.evaluate_discussion_proposal(target_group, target_proposal);
    return 'closed';
  end if;
  return tripmate_private.evaluate_discussion_proposal(target_group, target_proposal);
end;
$$;

create or replace function public.discussion_comment(target_group uuid, target_proposal uuid, body text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  new_id uuid;
begin
  if not exists (select 1 from public.proposals as p
      where p.group_id = target_group and p.id = target_proposal and p.item_type is not null) then
    raise exception 'item proposal not found' using errcode = '22023';
  end if;
  insert into public.comments (group_id, proposal_id, member_id, body)
    values (target_group, target_proposal, caller, body) returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.discussion_remove_comment(target_group uuid, target_comment uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
begin
  delete from public.comments where group_id = target_group and id = target_comment and member_id = caller;
  if not found then raise exception 'only the author can remove this comment' using errcode = '42501'; end if;
end;
$$;

create or replace function public.checklist_save(target_group uuid, target_item uuid, entry_text text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  saved_id uuid;
begin
  if target_item is null then
    insert into public.checklist_items (group_id, text, created_by)
      values (target_group, btrim(entry_text), caller) returning id into saved_id;
  else
    update public.checklist_items set text = btrim(entry_text)
      where group_id = target_group and id = target_item returning id into saved_id;
    if not found then raise exception 'checklist entry not found' using errcode = '22023'; end if;
  end if;
  return saved_id;
end;
$$;

create or replace function public.checklist_remove(target_group uuid, target_item uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform tripmate_private.lock_discussion_member(target_group);
  delete from public.checklist_items where group_id = target_group and id = target_item;
  if not found then raise exception 'checklist entry not found' using errcode = '22023'; end if;
end;
$$;

create or replace function public.checklist_tick(target_group uuid, target_item uuid, ticked boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  prev_ticker uuid;
begin
  select ticked_by into prev_ticker from public.checklist_items
    where group_id = target_group and id = target_item for update;
  if not found then raise exception 'checklist entry not found' using errcode = '22023'; end if;
  if ticked is null then raise exception 'tick state required' using errcode = '22023'; end if;

  if ticked then
    -- Never replace the original ticker, even if old UIs submit a stale tick.
    if prev_ticker is not null then return; end if;
    update public.checklist_items set ticked_by = caller, ticked_at = clock_timestamp() where id = target_item;
  else
    if prev_ticker is null then return; end if;
    if prev_ticker <> caller then raise exception 'only the ticker can untick this entry' using errcode = '42501'; end if;
    update public.checklist_items set ticked_by = null, ticked_at = null where id = target_item;
  end if;
end;
$$;

create or replace function public.budget_save(target_group uuid, target_item uuid, entry jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  entry_title text := btrim(entry->>'title');
  entry_category text := entry->>'category';
  entry_amount numeric := nullif(entry->>'amount', '')::numeric;
  entry_currency text := upper(btrim(entry->>'currency'));
  saved_id uuid;
begin
  if entry_title is null or char_length(entry_title) not between 1 and 100
    or entry_category is null or entry_category not in ('flight', 'stay', 'food', 'play', 'other')
    or entry_amount is null or not (entry_amount >= 0 and entry_amount < 1000000000)
    or round(entry_amount, 2) >= 1000000000
    or entry_currency is null or entry_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid budget estimate' using errcode = '22023';
  end if;
  if target_item is null then
    insert into public.items (group_id, type, title, cost_estimate, currency, meta, status, created_by)
      values (target_group, 'budget', entry_title, round(entry_amount, 2), entry_currency,
        jsonb_build_object('category', entry_category), 'adopted', caller)
      returning id into saved_id;
  else
    update public.items set title = entry_title, cost_estimate = round(entry_amount, 2),
      currency = entry_currency, meta = meta || jsonb_build_object('category', entry_category)
      where group_id = target_group and id = target_item and type = 'budget' and status = 'adopted'
        and source_proposal_id is null returning id into saved_id;
    if not found then raise exception 'budget entry not found' using errcode = '22023'; end if;
  end if;
  return saved_id;
end;
$$;

create or replace function public.budget_remove(target_group uuid, target_item uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform tripmate_private.lock_discussion_member(target_group);
  delete from public.items where group_id = target_group and id = target_item and type = 'budget'
    and status = 'adopted' and source_proposal_id is null;
  if not found then raise exception 'budget entry not found' using errcode = '22023'; end if;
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
        p.cost_estimate, p.currency, p.member_id as created_by, p.created_at, p.deadline_at, p.status, p.as_proposal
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
      select c.id, c.text, c.created_by, c.created_at, c.ticked_by, c.ticked_at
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
        i.currency, i.meta, i.created_at
      from public.items as i where i.group_id = target_group and i.type <> 'budget' and i.status = 'adopted'
    ) as i), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.discussion_read(uuid), public.discussion_add(uuid, jsonb),
  public.discussion_vote(uuid, uuid, text), public.discussion_comment(uuid, uuid, text),
  public.discussion_remove_comment(uuid, uuid), public.checklist_save(uuid, uuid, text),
  public.checklist_remove(uuid, uuid), public.checklist_tick(uuid, uuid, boolean),
  public.budget_save(uuid, uuid, jsonb), public.budget_remove(uuid, uuid) from public, anon, authenticated;

grant execute on function public.discussion_read(uuid), public.discussion_add(uuid, jsonb),
  public.discussion_vote(uuid, uuid, text), public.discussion_comment(uuid, uuid, text),
  public.discussion_remove_comment(uuid, uuid), public.checklist_save(uuid, uuid, text),
  public.checklist_remove(uuid, uuid), public.checklist_tick(uuid, uuid, boolean),
  public.budget_save(uuid, uuid, jsonb), public.budget_remove(uuid, uuid) to authenticated;

commit;
