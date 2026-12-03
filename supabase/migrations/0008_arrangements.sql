begin;

-- Unify the direct and voted entry forms without reclassifying legacy proposals.
-- Voted arrangements keep their label/flag on the source proposal; direct
-- arrangements have no proposal row and keep the same fields on the item.
alter table public.proposals add column if not exists arrangement boolean not null default false;
alter table public.proposals drop constraint if exists proposal_arrangement_shape,
  add constraint proposal_arrangement_shape check (not arrangement or simple_proposal);
alter table public.items
  add column if not exists arrangement boolean not null default false,
  add column if not exists location_name text;
alter table public.items
  drop constraint if exists item_arrangement_shape,
  add constraint item_arrangement_shape check (
    (not arrangement and location_name is null) or
    (arrangement and type = 'place' and day_date is not null and source_proposal_id is null
      and (location_name is null or char_length(btrim(location_name)) > 0 and char_length(location_name) <= 160)
      and (lat is null or location_name is not null))
  ),
  drop constraint if exists items_discussion_time,
  add constraint items_discussion_time check (
    item_time is null or type = 'timeline' or (type = 'place' and (arrangement or source_proposal_id is not null))
  );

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
      and (item_type = 'timeline' or arrangement or item_time is null)
      and (cost_estimate is null or (cost_estimate >= 0 and cost_estimate < 1000000000))
      and (currency is null or currency ~ '^[A-Z]{3}$')
      and (lat is null or lat between -90 and 90)
      and (lng is null or lng between -180 and 180)
      and deadline_at is not null and deadline_at = created_at + interval '24 hours'
      and status is not null and status in ('open', 'adopted', 'rejected')
      and as_proposal)
  );

create or replace function public.discussion_add(target_group uuid, entry jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  entry_type text := entry->>'type';
  entry_title text := entry->>'title';
  simple boolean := coalesce((entry->>'simple_proposal')::boolean,false);
  arrangement_input boolean := coalesce((entry->>'arrangement')::boolean,false);
  location_name_input text := entry->>'location_name';
  entry_lat double precision;
  entry_lng double precision;
  entry_body text := nullif(entry->>'body', '');
  entry_date date := nullif(entry->>'day_date', '')::date;
  entry_time time := nullif(entry->>'time', '')::time;
  entry_cost numeric := nullif(entry->>'cost_estimate', '')::numeric;
  entry_currency text := nullif(upper(btrim(entry->>'currency')), '');
  with_vote boolean := coalesce((entry->>'as_proposal')::boolean, false);
  starts timestamptz := clock_timestamp();
  new_id uuid;
begin
  if (entry ? 'lat' and jsonb_typeof(entry->'lat') not in ('number', 'null'))
    or (entry ? 'lng' and jsonb_typeof(entry->'lng') not in ('number', 'null')) then
    raise exception 'coordinates must be numeric' using errcode = '22023';
  end if;
  entry_lat := (entry->>'lat')::double precision;
  entry_lng := (entry->>'lng')::double precision;
  if (entry_lat is null) <> (entry_lng is null)
    or (entry_lat is not null and (entry_type <> 'place' or entry_lat not between -90 and 90
      or entry_lng not between -180 and 180)) then
    raise exception 'invalid place coordinates' using errcode = '22023';
  end if;
  if entry_type is null or entry_type not in ('stay', 'transport', 'see', 'eat', 'book', 'place', 'timeline', 'budget_note')
    or entry_title is null or char_length(btrim(entry_title)) not between 1 and 100
    or char_length(entry_title) > 100 or char_length(entry_body) > 2000
    or (arrangement_input and not simple)
    or (entry_type <> 'timeline' and not arrangement_input and entry_time is not null)
    or (entry_cost is not null and not (entry_cost >= 0 and entry_cost < 1000000000))
    or (entry_currency is not null and entry_currency !~ '^[A-Z]{3}$') then
    raise exception 'invalid itinerary entry' using errcode = '22023';
  end if;

  if btrim(location_name_input) = '' then location_name_input := null; end if;
  if location_name_input is not null and (not simple or char_length(location_name_input) > 160) then
    raise exception 'invalid proposal place name' using errcode = '22023';
  end if;
  if simple and (entry_type <> 'place' or entry_date is null or (entry_lat is not null and location_name_input is null)
    or not exists (
      select 1 from public.groups as g join public.proposals as p
        on p.id = g.confirmed_proposal_id and p.group_id = g.id
      where g.id = target_group and g.status = 'confirmed' and entry_date between p.start_date and p.end_date
    )) then
    raise exception 'choose a day within the confirmed trip' using errcode = '22023';
  end if;

  if (entry_type = 'timeline' or arrangement_input) and not with_vote then
    insert into public.items (
      group_id, type, title, body, day_date, item_time, cost_estimate, currency,
      status, created_by, created_at, arrangement, location_name, lat, lng
    ) values (
      target_group, entry_type, entry_title, entry_body, entry_date, entry_time, entry_cost,
      entry_currency, 'adopted', caller, starts, arrangement_input, location_name_input, entry_lat, entry_lng
    ) returning id into new_id;
  else
    insert into public.proposals (
      group_id, member_id, item_type, title, body, day_date, item_time, cost_estimate, currency, lat, lng,
      created_at, deadline_at, status, as_proposal, simple_proposal, location_name, arrangement
    ) values (
      target_group, caller, entry_type, entry_title, entry_body, entry_date, entry_time, entry_cost,
      entry_currency, entry_lat, entry_lng, starts, starts + interval '24 hours', 'open', true, simple, location_name_input, arrangement_input
    ) returning id into new_id;
  end if;
  return new_id;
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
        p.cost_estimate, p.currency, p.member_id as created_by, p.created_at, p.deadline_at, p.status, p.as_proposal, p.lat, p.lng, p.place_label, p.sort_order, p.simple_proposal, p.location_name, p.arrangement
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
        coalesce(p.sort_order, i.sort_order) as sort_order, coalesce(p.simple_proposal, i.arrangement) as simple_proposal,
        coalesce(p.location_name, i.location_name) as location_name,
        coalesce(p.arrangement, i.arrangement) as arrangement
      from public.items as i
      left join public.proposals as p on p.group_id = i.group_id and p.id = i.source_proposal_id
      where i.group_id = target_group and i.type <> 'budget' and i.status = 'adopted'
    ) as i), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.discussion_add(uuid, jsonb), public.discussion_read(uuid) from public, anon, authenticated;
grant execute on function public.discussion_add(uuid, jsonb), public.discussion_read(uuid) to authenticated;

commit;
