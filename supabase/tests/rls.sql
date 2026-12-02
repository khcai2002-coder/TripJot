-- Run against a local Supabase database after applying both migrations.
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

update public.groups set creator_member_id = '30000000-0000-4000-8000-000000000001'
  where id = '20000000-0000-4000-8000-000000000001';

insert into public.proposals (id, group_id, member_id, destination) values
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Beach'),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', 'City');

update public.proposals set country_code = 'PT', start_date = '2030-12-03', end_date = '2030-12-05';

insert into public.proposals (id, group_id, member_id, destination) values
  ('40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001',
   '30000000-0000-4000-8000-000000000001', 'Legacy');

insert into public.items (group_id, type, title, created_by, status) values
  ('20000000-0000-4000-8000-000000000001', 'stay', 'Guesthouse', '30000000-0000-4000-8000-000000000001', 'adopted'),
  ('20000000-0000-4000-8000-000000000002', 'see', 'Museum', '30000000-0000-4000-8000-000000000003', 'proposed');

insert into public.votes (group_id, proposal_id, member_id, choice) values
  ('20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', 'yes');

set local role anon;
select pg_temp.check_result(auth.uid() is null, 'anon has no user');
select pg_temp.expect_error('select id from public.groups', '42501', 'anon read denied');
select pg_temp.expect_error('insert into public.proposals (destination) values (''City'')', '42501', 'anon write denied');
select pg_temp.expect_error('select public.join_group(repeat(''a'', 32), ''Guest'')', '42501', 'anon RPC denied');

select pg_temp.expect_error('select id from public.items', '42501', 'anon items denied');
select pg_temp.expect_error('select public.confirm_trip(null, null)', '42501', 'anon confirm denied');
select pg_temp.expect_error('select public.reopen_trip(null)', '42501', 'anon reopen denied');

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
    'insert into public.proposals (group_id, member_id, destination, country_code, start_date, end_date) values (%L, %L, ''City'', ''PT'', ''2030-12-03'', ''2030-12-05'')', group_b, lin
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

do $$
declare
  group_a constant uuid := '20000000-0000-4000-8000-000000000001';
  beach constant uuid := '40000000-0000-4000-8000-000000000001';
  city constant uuid := '40000000-0000-4000-8000-000000000002';
  legacy constant uuid := '40000000-0000-4000-8000-000000000003';
  ming constant uuid := '30000000-0000-4000-8000-000000000001';
  new_group uuid;
begin
  new_group := public.create_group('New group', null, 'Ming');
  perform pg_temp.check_result(
    (select creator_member_id = public.my_member(new_group) from public.groups where id = new_group),
    'create group records creator membership'
  );
  perform pg_temp.check_result((select array_agg(title) from public.items) = array['Guesthouse'], 'only own group items readable');
  perform pg_temp.expect_error('insert into public.items (title) values (''New item'')', '42501', 'client item insert denied');
  perform pg_temp.expect_error('update public.items set title = ''Changed''', '42501', 'client item update denied');
  perform pg_temp.expect_error('delete from public.items', '42501', 'client item delete denied');
  perform pg_temp.expect_error(format('select public.confirm_trip(%L, %L)', group_a, city), '22023', 'cannot confirm another group proposal');
  perform pg_temp.expect_error(format('select public.confirm_trip(%L, %L)', group_a, legacy), '22023', 'incomplete legacy proposal cannot be confirmed');
  perform pg_temp.expect_error(format(
    'insert into public.proposals (group_id, member_id, country_code, start_date) values (%L, %L, ''PT'', ''2030-12-03'')',
    group_a, ming), '42501', 'new proposals require complete dates');
  perform pg_temp.expect_error(format(
    'insert into public.proposals (group_id, member_id, start_date, end_date) values (%L, %L, ''2030-12-03'', ''2030-12-05'')',
    group_a, ming), '42501', 'new proposals require a country');

  insert into public.proposals (group_id, member_id, country_code, start_date, end_date)
    values (group_a, ming, 'PT', '2030-01-01', '2030-03-01');
  perform pg_temp.expect_error(format(
    'insert into public.proposals (group_id, member_id, country_code, start_date, end_date) values (%L, %L, ''PT'', ''2030-01-01'', ''2030-03-02'')',
    group_a, ming), '23514', '61 inclusive days rejected');
  perform pg_temp.expect_error(format(
    'insert into public.proposals (group_id, member_id, country_code, start_date, end_date) values (%L, %L, ''ZZ'', ''2030-01-01'', ''2030-03-01'')',
    group_a, ming), '23514', 'unassigned country code ZZ rejected');

  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
  perform pg_temp.expect_error(format('select public.confirm_trip(%L, %L)', group_a, beach), '42501', 'non-creator confirm denied');
  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
  perform public.confirm_trip(group_a, beach);
  perform pg_temp.check_result(
    (select status = 'confirmed' and confirmed_proposal_id = beach and confirmed_at is not null
       from public.groups where id = group_a), 'confirmation stores the plan and timestamp');
  perform pg_temp.expect_error(format('select public.confirm_trip(%L, %L)', group_a, beach), '22023', 'cannot confirm twice');
  perform pg_temp.expect_error(format(
    'insert into public.proposals (group_id, member_id, country_code, start_date, end_date) values (%L, %L, ''PT'', ''2030-12-03'', ''2030-12-05'')',
    group_a, ming), '42501', 'confirmed group rejects new proposals');
  perform pg_temp.expect_error(format('select public.cast_vote(%L, %L, ''yes'')', group_a, beach), '42501', 'confirmed group rejects vote changes');
  update public.votes set choice = 'yes' where group_id = group_a and proposal_id = beach and member_id = ming;
  perform pg_temp.check_result(not found, 'direct update of a confirmed vote affects no rows');
  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
  perform pg_temp.expect_error(format('select public.cast_vote(%L, %L, ''yes'')', group_a, beach), '42501', 'confirmed group rejects new votes');
  perform pg_temp.expect_error(format('select public.reopen_trip(%L)', group_a), '42501', 'non-creator reopen denied');
  perform pg_temp.check_result((select status from public.groups where id = group_a) = 'confirmed', 'members see confirmation');
  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
  perform public.reopen_trip(group_a);
  perform pg_temp.check_result(
    (select status = 'planning' and confirmed_proposal_id is null and confirmed_at is null
       from public.groups where id = group_a), 'reopening clears confirmation');
  perform public.cast_vote(group_a, beach, 'yes');
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select pg_temp.expect_error(
  'select public.confirm_trip(''20000000-0000-4000-8000-000000000002'', ''40000000-0000-4000-8000-000000000002'')',
  '42501', 'creatorless group cannot be confirmed by a member'
);
select pg_temp.expect_error(
  'update public.groups set creator_member_id = ''30000000-0000-4000-8000-000000000003''
   where id = ''20000000-0000-4000-8000-000000000002''',
  '42501', 'member cannot claim ownership of a creatorless group'
);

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
    'insert into public.proposals (group_id, member_id, destination, country_code, start_date, end_date) values (%L, %L, ''City'', ''PT'', ''2030-12-03'', ''2030-12-05'')', group_a, ming
  ), '42501', 'old device loses write access');
end;
$$;

rollback;
