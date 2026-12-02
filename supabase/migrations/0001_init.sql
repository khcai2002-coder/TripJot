begin;

create schema tripmate_private;
revoke all on schema tripmate_private from public;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  dates text check (char_length(dates) <= 100),
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', '')
    check (invite_code ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 50),
  unique (group_id, user_id),
  unique (group_id, id)
);
create unique index members_group_name on public.members (group_id, lower(btrim(display_name)));
create index members_user_group on public.members (user_id, group_id);

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  member_id uuid not null,
  destination text not null check (char_length(btrim(destination)) between 1 and 100),
  rough_dates text check (char_length(rough_dates) <= 100),
  budget_estimate text check (char_length(budget_estimate) <= 100),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  unique (group_id, id),
  foreign key (group_id, member_id) references public.members (group_id, id) on delete cascade
);
create index proposals_group_created on public.proposals (group_id, created_at);
create index proposals_author on public.proposals (group_id, member_id);

create table public.votes (
  group_id uuid not null,
  proposal_id uuid not null,
  member_id uuid not null,
  choice text not null check (choice in ('yes', 'maybe', 'no')),
  primary key (group_id, proposal_id, member_id),
  foreign key (group_id, proposal_id) references public.proposals (group_id, id) on delete cascade,
  foreign key (group_id, member_id) references public.members (group_id, id) on delete cascade
);
create index votes_member on public.votes (group_id, member_id);

alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.proposals enable row level security;
alter table public.votes enable row level security;

revoke all on public.groups, public.members, public.proposals, public.votes from public, anon, authenticated;
grant select on public.groups, public.proposals, public.votes to authenticated;
grant select (id, group_id, display_name) on public.members to authenticated;
grant insert (group_id, member_id, destination, rough_dates, budget_estimate, note)
  on public.proposals to authenticated;
grant insert (group_id, proposal_id, member_id, choice), update (choice)
  on public.votes to authenticated;

-- The owner can resolve membership without recursively invoking members RLS.
create function tripmate_private.current_member(target_group uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.members where group_id = target_group and user_id = (select auth.uid())
$$;
revoke all on function tripmate_private.current_member(uuid) from public, anon, authenticated;
grant execute on function tripmate_private.current_member(uuid) to authenticated;

-- Group rows and their invite codes are visible only to current members.
create policy groups_read on public.groups for select to authenticated
  using (tripmate_private.current_member(id) is not null);

-- Members can see the display names in their own groups.
create policy members_read on public.members for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

-- Members can read proposals in their own groups.
create policy proposals_read on public.proposals for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

-- A proposal must be authored by the caller's member row in that group.
create policy proposals_add on public.proposals for insert to authenticated
  with check (member_id = tripmate_private.current_member(group_id));

-- Members can see votes in their own groups to calculate tallies.
create policy votes_read on public.votes for select to authenticated
  using (tripmate_private.current_member(group_id) is not null);

-- Callers can cast a vote only as their own group member.
create policy votes_add on public.votes for insert to authenticated
  with check (member_id = tripmate_private.current_member(group_id));

-- Both the existing vote and the updated vote must belong to the caller.
create policy votes_change on public.votes for update to authenticated
  using (member_id = tripmate_private.current_member(group_id))
  with check (member_id = tripmate_private.current_member(group_id));

-- Identity comes from the JWT. Create the group and its first member atomically.
create function public.create_group(title text, dates text, name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  new_group uuid;
begin
  if caller is null then raise exception 'authentication required'; end if;
  insert into public.groups (title, dates)
    values (btrim(title), nullif(btrim(dates), '')) returning id into new_group;
  insert into public.members (group_id, user_id, display_name)
    values (new_group, caller, btrim(name));
  return new_group;
end;
$$;

-- Serialize joins/reclaims for each invite. A reclaim requires an exact member
-- ID match within the invite's group and the submitted (case-insensitive) name.
create function public.join_group(code text, name text, reclaim_member_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  target_group uuid;
  existing_member public.members%rowtype;
  clean_name text := btrim(name);
begin
  if caller is null then raise exception 'authentication required'; end if;
  if clean_name is null or char_length(clean_name) not between 1 and 50 then
    return jsonb_build_object('status', 'invalid_name');
  end if;

  select id into target_group from public.groups
    where invite_code = lower(btrim(code)) for update;
  if target_group is null then return jsonb_build_object('status', 'invalid_invite'); end if;

  if tripmate_private.current_member(target_group) is not null then
    return jsonb_build_object('status', 'joined', 'groupId', target_group);
  end if;

  select * into existing_member from public.members
    where group_id = target_group and lower(btrim(display_name)) = lower(clean_name) for update;
  if reclaim_member_id is not null then
    if existing_member.id is distinct from reclaim_member_id then
      return jsonb_build_object('status', 'reclaim_unavailable');
    end if;
    update public.members set user_id = caller where id = existing_member.id;
  elsif existing_member.id is not null then
    return jsonb_build_object('status', 'duplicate', 'memberId', existing_member.id,
      'displayName', existing_member.display_name);
  else
    insert into public.members (group_id, user_id, display_name)
      values (target_group, caller, clean_name);
  end if;
  return jsonb_build_object('status', 'joined', 'groupId', target_group);
end;
$$;

-- Resolve the caller's member ID without exposing auth user IDs on the roster.
create function public.my_member(target_group uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select tripmate_private.current_member(target_group)
$$;

-- PostgREST upserts can update key columns internally. Expose a narrow RPC so
-- authenticated callers only have direct UPDATE permission on the vote choice.
create function public.cast_vote(target_group uuid, target_proposal uuid, vote_choice text)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.votes (group_id, proposal_id, member_id, choice)
  values (target_group, target_proposal, public.my_member(target_group), vote_choice)
  on conflict (group_id, proposal_id, member_id) do update set choice = excluded.choice;
end;
$$;

revoke all on function public.create_group(text, text, text), public.join_group(text, text, uuid),
  public.my_member(uuid), public.cast_vote(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_group(text, text, text), public.join_group(text, text, uuid),
  public.my_member(uuid), public.cast_vote(uuid, uuid, text) to authenticated;

commit;
