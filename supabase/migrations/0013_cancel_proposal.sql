begin;

-- Only the member who started a vote can withdraw it, and only while it is
-- still open. Votes, comments and photo rows go with it (foreign keys cascade).
-- The removed photo paths are returned so the uploader can delete the files.
create or replace function public.discussion_cancel(target_group uuid, target_proposal uuid)
returns text[] language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := tripmate_private.lock_discussion_member(target_group);
  owner uuid;
  paths text[];
begin
  select p.member_id into owner
    from public.proposals as p
    where p.id = target_proposal and p.group_id = target_group and p.item_type is not null
    for update;
  if not found then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if owner is distinct from caller then
    raise exception 'only the proposer can cancel this proposal' using errcode = '42501';
  end if;
  -- Settles an expired vote first, so a closed result is never withdrawn.
  if tripmate_private.evaluate_discussion_proposal(target_group, target_proposal) <> 'open' then
    raise exception 'proposal is no longer open' using errcode = '55000';
  end if;
  select coalesce(array_agg(a.storage_path), '{}') into paths
    from public.arrangement_photos as a
    where a.group_id = target_group and a.proposal_id = target_proposal;
  delete from public.proposals as p where p.id = target_proposal and p.group_id = target_group;
  return paths;
end;
$$;

revoke all on function public.discussion_cancel(uuid, uuid) from public, anon, authenticated;
grant execute on function public.discussion_cancel(uuid, uuid) to authenticated;

commit;
