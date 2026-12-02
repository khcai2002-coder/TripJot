-- Run against a local Supabase database after applying 0001_init.sql.
begin;

create function pg_temp.check_result(ok boolean, label text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Failed: %', label; end if;
end;
$$;

create function pg_temp.expect_error(statement text, expected text, label text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected SQLSTATE %: %', expected, label;
exception when others then
  if sqlstate <> expected then raise; end if;
end;
$$;

insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000004');

insert into public.groups (id, title, invite_code) values
  ('20000000-0000-4000-8000-000000000001', 'Group A', repeat('a', 32)),
  ('20000000-0000-4000-8000-000000000002', 'Group B', repeat('b', 32));

insert into public.members (id, group_id, user_id, display_name) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Ming'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Jia'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', 'Lin');

insert into public.proposals (id, group_id, member_id, destination) values
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Beach'),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', 'City');

insert into public.votes (group_id, proposal_id, member_id, choice) values
  ('20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', 'yes');

set local role anon;
select pg_temp.check_result(auth.uid() is null, 'anon has no user');
select pg_temp.expect_error('select id from public.groups', '42501', 'anon read denied');
select pg_temp.expect_error('insert into public.proposals (destination) values (''City'')', '42501', 'anon write denied');
select pg_temp.expect_error('select public.join_group(repeat(''a'', 32), ''Guest'')', '42501', 'anon RPC denied');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

do $$
declare
  group_a constant uuid := '20000000-0000-4000-8000-000000000001';
  group_b constant uuid := '20000000-0000-4000-8000-000000000002';
  ming constant uuid := '30000000-0000-4000-8000-000000000001';
  jia constant uuid := '30000000-0000-4000-8000-000000000002';
  lin constant uuid := '30000000-0000-4000-8000-000000000003';
  beach constant uuid := '40000000-0000-4000-8000-000000000001';
begin
  perform pg_temp.check_result((select count(*) from public.groups where id = group_a) = 1, 'own group visible');
  perform pg_temp.check_result(not exists (select id from public.groups where id = group_b), 'cross-group group read denied');
  perform pg_temp.check_result(not exists (select id from public.members where group_id = group_b), 'cross-group member read denied');
  perform pg_temp.check_result(not exists (select id from public.proposals where group_id = group_b), 'cross-group proposal read denied');
  perform pg_temp.check_result(not exists (select choice from public.votes where group_id = group_b), 'cross-group vote read denied');

  perform pg_temp.expect_error(format(
    'insert into public.proposals (group_id, member_id, destination) values (%L, %L, ''City'')', group_b, lin
  ), '42501', 'cross-group write denied');
  perform pg_temp.expect_error(format(
    'insert into public.votes (group_id, proposal_id, member_id, choice) values (%L, %L, %L, ''yes'')', group_a, beach, jia
  ), '42501', 'voting as another member denied');

  perform public.cast_vote(group_a, beach, 'yes');
  perform pg_temp.expect_error(format(
    'insert into public.votes (group_id, proposal_id, member_id, choice) values (%L, %L, %L, ''maybe'')', group_a, beach, ming
  ), '23505', 'duplicate vote insert rejected');
  perform public.cast_vote(group_a, beach, 'no');
  perform pg_temp.check_result(
    (select array_agg(choice) from public.votes where proposal_id = beach and member_id = ming) = array['no'],
    'vote RPC updates the existing vote'
  );
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';

do $$
declare
  group_a constant uuid := '20000000-0000-4000-8000-000000000001';
  ming constant uuid := '30000000-0000-4000-8000-000000000001';
  result jsonb;
begin
  perform pg_temp.check_result(public.join_group(repeat('f', 32), 'Guest')->>'status' = 'invalid_invite', 'wrong invite rejected');
  perform pg_temp.check_result(not exists (select id from public.groups where id = group_a), 'new device starts without access');

  result := public.join_group(repeat('a', 32), 'Ming');
  perform pg_temp.check_result(result->>'status' = 'duplicate' and result->>'memberId' = ming::text, 'reclaim prompt');
  perform pg_temp.check_result(public.join_group(repeat('a', 32), 'Ming', ming)->>'status' = 'joined', 'reclaim succeeds');
  perform pg_temp.check_result(public.my_member(group_a) = ming, 'new device inherits membership');
  perform pg_temp.check_result(exists (select id from public.groups where id = group_a), 'new device can read the group');
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

do $$
declare
  group_a constant uuid := '20000000-0000-4000-8000-000000000001';
  ming constant uuid := '30000000-0000-4000-8000-000000000001';
begin
  perform pg_temp.check_result(public.my_member(group_a) is null, 'old device loses membership');
  perform pg_temp.check_result(not exists (select id from public.groups where id = group_a), 'old device loses group read access');
  perform pg_temp.expect_error(format(
    'insert into public.proposals (group_id, member_id, destination) values (%L, %L, ''City'')', group_a, ming
  ), '42501', 'old device loses write access');
end;
$$;

rollback;
