begin;

alter table public.groups
  add column if not exists creator_member_id uuid,
  add column if not exists status text not null default 'planning',
  add column if not exists confirmed_proposal_id uuid,
  add column if not exists confirmed_at timestamptz;

alter table public.groups
  drop constraint if exists groups_creator,
  drop constraint if exists groups_confirmed_proposal,
  drop constraint if exists groups_trip_state,
  add constraint groups_creator foreign key (id, creator_member_id)
    references public.members (group_id, id) on delete set null (creator_member_id),
  add constraint groups_confirmed_proposal foreign key (id, confirmed_proposal_id)
    references public.proposals (group_id, id) on delete no action deferrable initially deferred,
  add constraint groups_trip_state check (
    (status = 'planning' and confirmed_proposal_id is null and confirmed_at is null)
    or (status = 'confirmed' and confirmed_proposal_id is not null and confirmed_at is not null)
  );

alter table public.proposals
  add column if not exists country_code text,
  add column if not exists start_date date,
  add column if not exists end_date date,
  alter column destination drop not null;

-- ISO 3166-1 alpha-2 assignments, matching src/trips/countries.ts.
alter table public.proposals
  drop constraint if exists proposals_trip_dates,
  drop constraint if exists proposals_country,
  add constraint proposals_country check (country_code in (
    'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU',
    'AW', 'AX', 'AZ', 'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL',
    'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CC',
    'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV',
    'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG',
    'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 'GA', 'GB', 'GD',
    'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT',
    'GU', 'GW', 'GY', 'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM',
    'IN', 'IO', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH',
    'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK',
    'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH',
    'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW',
    'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR',
    'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR',
    'PS', 'PT', 'PW', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC',
    'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS',
    'ST', 'SV', 'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL',
    'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY',
    'UZ', 'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU', 'WF', 'WS', 'YE', 'YT', 'ZA',
    'ZM', 'ZW'
  )),
  add constraint proposals_trip_dates check (end_date >= start_date and end_date - start_date < 60);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  type text not null check (type in ('stay', 'transport', 'budget', 'see', 'eat', 'book')),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text check (char_length(body) <= 2000),
  day_date date,
  cost_estimate numeric check (cost_estimate >= 0 and cost_estimate < 1000000000),
  currency text check (currency ~ '^[A-Z]{3}$'),
  meta jsonb not null default '{}'
    check (jsonb_typeof(meta) = 'object')
    check (not (meta ? 'flight') or (jsonb_typeof(meta->'flight') = 'string' and char_length(meta->>'flight') <= 20))
    check (not (meta ? 'seat') or (jsonb_typeof(meta->'seat') = 'string' and char_length(meta->>'seat') <= 20))
    check (not (meta ? 'gate') or (jsonb_typeof(meta->'gate') = 'string' and char_length(meta->>'gate') <= 20)),
  status text not null default 'proposed' check (status in ('proposed', 'adopted')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  foreign key (group_id, created_by) references public.members (group_id, id) on delete cascade
);
create index if not exists items_group_created on public.items (group_id, created_at, id);
alter table public.items enable row level security;
revoke all on public.items from public, anon, authenticated;
grant select on public.items to authenticated;
drop policy if exists items_read on public.items;
create policy items_read on public.items for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

-- TM-02 did not record which member created an existing group.
create or replace function public.create_group(title text, dates text, name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  new_group uuid;
  new_member uuid;
begin
  if caller is null then raise exception 'authentication required'; end if;
  insert into public.groups (title, dates)
    values (btrim(title), nullif(btrim(dates), '')) returning id into new_group;
  insert into public.members (group_id, user_id, display_name)
    values (new_group, caller, btrim(name)) returning id into new_member;
  update public.groups set creator_member_id = new_member where id = new_group;
  return new_group;
end;
$$;

-- Serialize planning writes with confirmation and reopening. The lock also
-- closes races with a concurrent name reclaim, which locks the same group.
create or replace function tripmate_private.planning_group(target_group uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  trip_status text;
begin
  if tripmate_private.current_member(target_group) is null then return false; end if;
  select status into trip_status from public.groups where id = target_group for update;
  return trip_status = 'planning' and tripmate_private.current_member(target_group) is not null;
end;
$$;

revoke all on function tripmate_private.planning_group(uuid) from public, anon, authenticated;
grant execute on function tripmate_private.planning_group(uuid) to authenticated;

grant insert (country_code, start_date, end_date) on public.proposals to authenticated;
revoke insert (rough_dates) on public.proposals from authenticated;
drop policy if exists proposals_add on public.proposals;
create policy proposals_add on public.proposals for insert to authenticated
  with check (tripmate_private.planning_group(group_id)
    and member_id = tripmate_private.current_member(group_id)
    and country_code is not null and start_date is not null and end_date is not null);

drop policy if exists votes_add on public.votes;
create policy votes_add on public.votes for insert to authenticated
  with check (tripmate_private.planning_group(group_id)
    and member_id = tripmate_private.current_member(group_id));

drop policy if exists votes_change on public.votes;
create policy votes_change on public.votes for update to authenticated
  using (exists (select 1 from public.groups where id = group_id and status = 'planning')
    and member_id = tripmate_private.current_member(group_id))
  with check (tripmate_private.planning_group(group_id)
    and member_id = tripmate_private.current_member(group_id));

create or replace function public.confirm_trip(group_id uuid, proposal_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  trip public.groups%rowtype;
begin
  select * into trip from public.groups where id = $1 for update;
  if trip.creator_member_id is null or trip.creator_member_id is distinct from tripmate_private.current_member($1) then
    raise exception 'only the creator can confirm the trip' using errcode = '42501';
  end if;
  if trip.status <> 'planning' then
    raise exception 'trip is already confirmed' using errcode = '22023';
  end if;
  if not exists (select 1 from public.proposals as p where p.group_id = $1 and p.id = $2
      and p.country_code is not null and p.start_date is not null and p.end_date is not null) then
    raise exception 'proposal must belong to the group and include a country and dates' using errcode = '22023';
  end if;
  update public.groups set status = 'confirmed', confirmed_proposal_id = $2, confirmed_at = now() where id = $1;
end;
$$;

create or replace function public.reopen_trip(group_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  trip public.groups%rowtype;
begin
  select * into trip from public.groups where id = $1 for update;
  if trip.creator_member_id is null or trip.creator_member_id is distinct from tripmate_private.current_member($1) then
    raise exception 'only the creator can reopen planning' using errcode = '42501';
  end if;
  update public.groups set status = 'planning', confirmed_proposal_id = null, confirmed_at = null where id = $1;
end;
$$;

revoke all on function public.confirm_trip(uuid, uuid), public.reopen_trip(uuid) from public, anon, authenticated;
grant execute on function public.confirm_trip(uuid, uuid), public.reopen_trip(uuid) to authenticated;

commit;
