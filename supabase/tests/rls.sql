-- Run against a local Supabase database after applying migrations 0001–0012.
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


-- Phase 4a: isolate a new four-member trip and a fifth authenticated outsider.
reset role;
insert into auth.users (id)
select ('a4000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 5) n;
insert into public.groups (id, title, invite_code)
values ('b4000000-0000-4000-8000-000000000001', 'Discussion RLS fixture', repeat('c', 32));
insert into public.members (id, group_id, user_id, display_name)
select ('c4000000-0000-4000-8000-00000000000' || n)::uuid,
       'b4000000-0000-4000-8000-000000000001',
       ('a4000000-0000-4000-8000-00000000000' || n)::uuid,
       'Tester ' || n
from generate_series(1, 4) n;
insert into public.proposals (id, group_id, member_id, destination, country_code, start_date, end_date)
values ('d4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000001',
        'c4000000-0000-4000-8000-000000000001', 'Fixture destination', 'PT', '2030-03-01', '2030-03-04');
update public.groups
set creator_member_id = 'c4000000-0000-4000-8000-000000000001',
    confirmed_proposal_id = 'd4000000-0000-4000-8000-000000000001',
    status = 'confirmed', confirmed_at = now()
where id = 'b4000000-0000-4000-8000-000000000001';

set local role anon;
set local request.jwt.claim.sub = '';
select pg_temp.expect_error('select public.discussion_read(null)', '42501', 'anon cannot read discussion');
select pg_temp.expect_error('select public.discussion_add(null, ''{}''::jsonb)', '42501', 'anon cannot add discussion entries');
select pg_temp.expect_error('select * from public.comments', '42501', 'anon cannot query comments');
select pg_temp.expect_error('select * from public.checklist_items', '42501', 'anon cannot query checklist');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = 'a4000000-0000-4000-8000-000000000001';

do $$
declare
  trip constant uuid := 'b4000000-0000-4000-8000-000000000001';
  trip_proposal constant uuid := 'd4000000-0000-4000-8000-000000000001';
  first_member constant uuid := 'c4000000-0000-4000-8000-000000000001';
  second_member constant uuid := 'c4000000-0000-4000-8000-000000000002';
  proposer_user constant text := 'a4000000-0000-4000-8000-000000000001';
  second_user constant text := 'a4000000-0000-4000-8000-000000000002';
  third_user constant text := 'a4000000-0000-4000-8000-000000000003';
  outside_user constant text := 'a4000000-0000-4000-8000-000000000005';
  adoption uuid;
  rejection uuid;
  schedule uuid;
  schedule_vote uuid;
  task uuid;
  spend uuid;
  note uuid;
  snapshot jsonb;
begin
  adoption := public.discussion_add(trip, '{"type":"see","title":"Museum plan","body":"Visit together","day_date":"2030-03-02","as_proposal":true}');
  rejection := public.discussion_add(trip, '{"type":"eat","title":"Other restaurant","as_proposal":true}');
  schedule := public.discussion_add(trip, '{"type":"timeline","title":"Meet by the station","day_date":"2030-03-01","time":"09:15"}');
  schedule_vote := public.discussion_add(trip, '{"type":"timeline","title":"Vote on the evening plan","day_date":"2030-03-02","time":"19:30","as_proposal":true}');
  task := public.checklist_save(trip, null, 'Reserve tickets');
  spend := public.budget_save(trip, null, '{"title":"Train","category":"flight","amount":22.50,"currency":"EUR"}');
  note := public.discussion_comment(trip, adoption, 'Tickets are refundable');
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'checklist') entry where entry->>'id' = task::text and entry->>'created_by' = first_member::text),
      'any member can create checklist entry as self');
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'budget') entry where entry->>'id' = spend::text and (entry->>'amount')::numeric = 22.50),
      'budget row is direct with amount and category');
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'items') entry where entry->>'id' = schedule::text
        and entry->>'type' = 'timeline' and entry->>'time' like '09:15%'),
      'timeline defaults to direct with its time');
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'proposals') entry where entry->>'id' = schedule_vote::text
        and entry->>'status' = 'open' and (entry->>'as_proposal')::boolean)
      and not exists (select 1 from jsonb_array_elements(snapshot->'items') entry where entry->>'title' = 'Vote on the evening plan'),
      'timeline votes only when explicitly proposed');
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'comments') entry
        where entry->>'id' = note::text and entry->>'member_id' = first_member::text),
      'comment is attached to the authenticated member');
  perform pg_temp.check_result(
    (select deadline_at - created_at = interval '24 hours' from public.proposals where id = adoption),
    'a proposal gets exactly 24 hours from creation');
  -- A planning group would accept ordinary legacy ballots. It still must not
  -- let an item vote bypass its dedicated state transition RPC.
  perform public.reopen_trip(trip);
  perform pg_temp.expect_error(format(
    'select public.cast_vote(%L,%L,''yes'')',trip,adoption), '42501', 'legacy voting cannot bypass item rules');
  perform pg_temp.expect_error(format(
    'insert into public.votes (group_id,proposal_id,member_id,choice) values (%L,%L,%L,''adopt'')', trip, adoption, first_member),
    '42501', 'even an authenticated member cannot write item votes directly');
  perform pg_temp.expect_error(format(
    'insert into public.votes (group_id,proposal_id,member_id,choice) values (%L,%L,%L,''adopt'')', trip, trip_proposal, first_member),
    '42501', 'legacy proposal still refuses the item-specific choice');
  perform public.confirm_trip(trip, trip_proposal);

  perform set_config('request.jwt.claim.sub', outside_user, true);
  perform pg_temp.check_result(not exists (select 1 from public.proposals where id = adoption), 'nonmember cannot read item proposals');
  perform pg_temp.check_result(not exists (select 1 from public.comments where id = note), 'nonmember cannot read comments');
  perform pg_temp.check_result(not exists (select 1 from public.checklist_items where id = task), 'nonmember cannot read checklist');
  perform pg_temp.check_result(not exists (select 1 from public.items where id in (spend, schedule)), 'nonmember cannot read budget or timeline rows');
  perform pg_temp.expect_error(format('select public.discussion_read(%L)',trip), '42501', 'nonmember cannot call discussion read');
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L)',trip,'{"type":"see","title":"Injected"}'), '42501', 'nonmember cannot add proposal');
  perform pg_temp.expect_error(format('select public.discussion_vote(%L,%L,''adopt'')',trip,adoption), '42501', 'nonmember cannot vote');
  perform pg_temp.expect_error(format('select public.discussion_comment(%L,%L,''Injected'')',trip,adoption), '42501', 'nonmember cannot comment');
  perform pg_temp.expect_error(format(
    'insert into public.comments (group_id,proposal_id,member_id,body) values (%L,%L,%L,''Injected'')',
    trip, adoption, first_member), '42501', 'nonmember cannot write comments directly');
  perform pg_temp.expect_error(format('select public.checklist_save(%L,%L,''Injected'')',trip,task), '42501', 'nonmember cannot edit checklist');
  perform pg_temp.expect_error(format('select public.checklist_tick(%L,%L,true)',trip,task), '42501', 'nonmember cannot tick checklist');
  perform pg_temp.expect_error(format('select public.checklist_remove(%L,%L)',trip,task), '42501', 'nonmember cannot delete checklist');
  perform pg_temp.expect_error(format('select public.budget_save(%L,%L,%L)',trip,spend,'{"title":"Injected","category":"other","amount":1,"currency":"EUR"}'), '42501',
    'nonmember cannot edit budget');
  perform pg_temp.expect_error(format('select public.budget_remove(%L,%L)',trip,spend), '42501', 'nonmember cannot remove budget');

  perform set_config('request.jwt.claim.sub', second_user, true);
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'comments') entry where entry->>'id' = note::text),
      'another member can read a group comment');
  perform pg_temp.expect_error(format(
      'select public.discussion_remove_comment(%L,%L)',trip,note), '42501', 'cannot delete another member comment');
  delete from public.comments where id = note;
  perform pg_temp.check_result(not found, 'direct delete of another member comment affects no rows');
  perform pg_temp.expect_error(format(
      'insert into public.comments (group_id,proposal_id,member_id,body) values (%L,%L,%L,''Injected'')',
      trip, adoption, first_member), '42501', 'member cannot post a comment as a different member');
  perform pg_temp.expect_error(format(
      'update public.checklist_items set ticked_by = %L where id = %L', second_member, task),
      '42501', 'members cannot bypass checklist RPC with a raw update');
  perform public.checklist_save(trip, task, 'Reserve updated tickets');
  perform public.checklist_tick(trip, task, true);
  perform public.budget_save(trip, spend, '{"title":"Rail","category":"other","amount":31.25,"currency":"EUR"}');
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'checklist') entry where entry->>'id' = task::text
        and entry->>'text' = 'Reserve updated tickets' and entry->>'ticked_by' = second_member::text
        and entry->>'ticked_at' is not null),
      'another member can edit and tick checklist and tick attributed to self');
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'budget') entry where entry->>'id' = spend::text
        and entry->>'title' = 'Rail' and (entry->>'amount')::numeric = 31.25),
      'another member can edit direct budget item');
  perform set_config('request.jwt.claim.sub', proposer_user, true);
  perform public.checklist_tick(trip, task, true);
  perform public.checklist_tick(trip, task, true);
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
    exists (select 1 from jsonb_array_elements(snapshot->'checklist') entry where entry->>'id' = task::text
      and jsonb_array_length(entry->'ticked_members') = 2
      and (entry->'ticked_members') @> jsonb_build_array(first_member, second_member)),
    'both members are recorded and a repeated tick is idempotent');
  perform public.checklist_tick(trip, task, false);
  perform pg_temp.check_result(
    (select count(*) = 1 and bool_and(member_id = second_member) from public.checklist_member_ticks where item_id = task),
    'first member unticks only their own row, preserving the second member');
  perform pg_temp.expect_error(format(
      'select public.checklist_tick(%L,%L,false)',trip,task), '42501', 'a member cannot untick someone else');
  perform pg_temp.expect_error(format(
      'delete from public.checklist_member_ticks where item_id = %L',task), '42501', 'raw tick deletes denied');
  perform set_config('request.jwt.claim.sub', outside_user, true);
  perform pg_temp.check_result(not exists (select 1 from public.checklist_member_ticks where item_id = task), 'outside member cannot read personal check rows');
  perform pg_temp.expect_error(format(
      'insert into public.checklist_member_ticks (group_id,item_id,member_id) values (%L,%L,%L)',
      trip, task, first_member), '42501', 'outside member cannot forge a tick');
  perform set_config('request.jwt.claim.sub', proposer_user, true);
  perform public.discussion_remove_comment(trip, note);
  perform pg_temp.check_result(not exists (select 1 from public.comments where id = note), 'comment author can delete their own');
  perform set_config('request.jwt.claim.sub', second_user, true);
  perform public.checklist_tick(trip, task, false);
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
      exists (select 1 from jsonb_array_elements(snapshot->'checklist') entry where entry->>'id' = task::text
        and entry->>'ticked_by' is null and entry->>'ticked_at' is null and entry->'ticked_members' = '[]'::jsonb),
      'ticker can untick and both ticker fields clear');
  perform public.checklist_tick(trip, task, true);
  perform public.checklist_remove(trip, task);
  perform pg_temp.check_result(not exists (select 1 from public.checklist_member_ticks where item_id = task), 'removing checklist entry cascades ticks');
  perform public.budget_remove(trip, spend);
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
      not exists (select 1 from jsonb_array_elements(snapshot->'checklist') entry where entry->>'id' = task::text)
      and not exists (select 1 from jsonb_array_elements(snapshot->'budget') entry where entry->>'id' = spend::text),
      'another member can delete direct checklist and budget entries');

  perform set_config('request.jwt.claim.sub', proposer_user, true);
  perform pg_temp.check_result(public.discussion_vote(trip, adoption, 'reject') = 'open', 'one reject out of four stays open');
  perform pg_temp.check_result(public.discussion_vote(trip, adoption, 'adopt') = 'open', 'voter can change choice while open');
  perform pg_temp.check_result(
    (select count(*) = 1 and min(choice) = 'adopt' from public.votes where proposal_id = adoption and member_id = first_member),
    'vote changes one existing row instead of creating a duplicate');
  perform pg_temp.check_result(public.discussion_vote(trip, rejection, 'reject') = 'open', 'early rejection requires half the roster');
  perform set_config('request.jwt.claim.sub', second_user, true);
  perform pg_temp.check_result(public.discussion_vote(trip, adoption, 'adopt') = 'open', '2 adopts of 4 do not adopt early');
  perform pg_temp.check_result(public.discussion_vote(trip, rejection, 'reject') = 'rejected', '2 rejects of 4 reject early');
  perform pg_temp.check_result(public.discussion_vote(trip, rejection, 'adopt') = 'closed', 'rejected proposal refuses a changed vote');
  perform pg_temp.check_result(
    (select choice = 'reject' from public.votes where proposal_id = rejection and member_id = second_member),
    'closed proposal refusal preserves the existing vote');
  perform set_config('request.jwt.claim.sub', third_user, true);
  perform pg_temp.check_result(public.discussion_vote(trip, adoption, 'adopt') = 'adopted', '3 adopts of 4 adopt early');
  perform pg_temp.check_result(public.discussion_vote(trip, adoption, 'reject') = 'closed', 'adopted proposal is locked');
  perform public.discussion_read(trip);
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
    (select count(*) = 1 from jsonb_array_elements(snapshot->'items') entry
      where entry->>'title' = 'Museum plan' and entry->>'type' = 'see' and entry->>'day_date' = '2030-03-02'),
    'adoption inserts exactly one matching itinerary row after multiple reads');
  perform pg_temp.check_result(
    not exists (select 1 from jsonb_array_elements(snapshot->'items') entry where entry->>'title' = 'Other restaurant'),
    'rejection never inserts itinerary rows');
end;
$$;

-- Seed closed-window fixtures as database owner; the 3/4 open row can otherwise
-- not exist through the RPC because a live strict majority closes immediately.
reset role;
insert into public.proposals (id, group_id, member_id, item_type, title, created_at, deadline_at, status, as_proposal)
select ('d4000000-0000-4000-8000-00000000000' || n)::uuid,
       'b4000000-0000-4000-8000-000000000001',
       'c4000000-0000-4000-8000-000000000001', 'book', 'Expired fixture ' || n,
       now() - interval '25 hours', now() - interval '1 hour', 'open', true
from generate_series(2,4) n;
insert into public.votes (group_id,proposal_id,member_id,choice)
select 'b4000000-0000-4000-8000-000000000001',
       ('d4000000-0000-4000-8000-00000000000' || entries.proposal)::uuid,
       ('c4000000-0000-4000-8000-00000000000' || entries.member)::uuid, 'adopt'
from (values (2,1),(2,2),(3,1),(3,2),(3,3),(4,1),(4,2)) entries(proposal,member);
set local role authenticated;
set local request.jwt.claim.sub = 'a4000000-0000-4000-8000-000000000003';

do $$
declare
  trip constant uuid := 'b4000000-0000-4000-8000-000000000001';
  tied constant uuid := 'd4000000-0000-4000-8000-000000000002';
  majority constant uuid := 'd4000000-0000-4000-8000-000000000003';
  late constant uuid := 'd4000000-0000-4000-8000-000000000004';
  snapshot jsonb;
begin
  perform pg_temp.check_result(public.discussion_vote(trip, late, 'adopt') = 'closed',
    'a third vote arriving after the deadline cannot steal adoption');
  perform pg_temp.check_result(
    (select status = 'rejected' from public.proposals where id = late)
    and (select count(*) = 2 from public.votes where proposal_id = late),
    'vote RPC persists deadline rejection without adding the late vote');
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(
    exists(select 1 from jsonb_array_elements(snapshot->'proposals') entry where entry->>'id' = tied::text and entry->>'status' = 'rejected'),
    '2 of 4 expire rejected when evaluated on read');
  perform pg_temp.check_result(
    exists(select 1 from jsonb_array_elements(snapshot->'proposals') entry where entry->>'id' = majority::text and entry->>'status' = 'adopted'),
    '3 of 4 expire adopted when evaluated on read');
  perform public.discussion_read(trip);
  perform pg_temp.check_result(
    (select count(*) = 1 from public.items where group_id = trip and source_proposal_id = majority),
    'the deadline read path is also idempotent');
end;
$$;


set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
do $$
declare
  trip constant uuid := '20000000-0000-4000-8000-000000000001';
  place uuid;
  snap jsonb;
  k bigint;
begin
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)',trip,
      '{"type":"place","title":"Only latitude","lat":38.7}'), '22023', 'reject half a coordinate pair');
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)',trip,
      '{"type":"place","title":"Invalid latitude","lat":91,"lng":-9.1}'), '22023', 'reject out-of-range coordinates');
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)',trip,
      '{"type":"see","title":"Not place","lat":38.7,"lng":-9.1}'), '22023', 'non-place coordinates denied');
  place := public.discussion_add(trip, '{"type":"place","title":"  Belém   Tower  ","lat":38.69,"lng":-9.21,"day_date":"2030-12-03","as_proposal":true,"raw":{"untrusted":true}}');
  snap := public.discussion_read(trip);
  select (entry->>'sort_order')::bigint into k from jsonb_array_elements(snap->'proposals') entry
    where entry->>'id' = place::text and entry->>'place_label' = '  Belém   Tower  '
       and (entry->>'lat')::numeric = 38.69 and (entry->>'lng')::numeric = -9.21 and not (entry ? 'raw');
  perform pg_temp.check_result(k is not null, 'open place retains exact typed label, validated pair and no raw response');
  perform pg_temp.check_result(public.discussion_vote(trip, place, 'adopt') = 'open', 'placing a pin does not override vote threshold');
  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
  perform pg_temp.check_result(public.discussion_vote(trip, place, 'adopt') = 'adopted', 'second member adopts place');
  snap := public.discussion_read(trip);
  perform pg_temp.check_result(exists (select 1 from jsonb_array_elements(snap->'items') entry
    where entry->>'place_label' = '  Belém   Tower  ' and (entry->>'lat')::numeric = 38.69
      and (entry->>'lng')::numeric = -9.21 and (entry->>'sort_order')::bigint = k and not (entry ? 'raw')),
    'adopted place exposes original title and coordinates with the proposal order');
  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
  perform pg_temp.check_result(not exists (select id from public.items where source_proposal_id = place), 'RLS hides adopted pin from other groups');
  perform pg_temp.expect_error(format('select public.discussion_read(%L)',trip), '42501', 'other groups cannot read pins through RPC');
end;
$$;

set local request.jwt.claim.sub = 'a4000000-0000-4000-8000-000000000001';
do $$
declare
  trip constant uuid := 'b4000000-0000-4000-8000-000000000001';
  basic uuid;
  located uuid;
  snapshot jsonb;
begin
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)', trip,
    '{"type":"place","title":"No day","simple_proposal":true}'), '22023', 'simple proposal day is required');
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)', trip,
    '{"type":"place","title":"Wrong day","simple_proposal":true,"day_date":"2030-03-05"}'), '22023', 'simple proposal day must be inside the trip');
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)', trip,
    '{"type":"place","title":"   ","simple_proposal":true,"day_date":"2030-03-03"}'), '22023', 'simple proposal title is required');
  basic := public.discussion_add(trip, '{"type":"place","title":"Walk after lunch","simple_proposal":true,"day_date":"2030-03-02"}');
  located := public.discussion_add(trip,
    '{"type":"place","title":"Group meetup","simple_proposal":true,"day_date":"2030-03-03","location_name":"  Belém   Tower  ","lat":38.691,"lng":-9.216,"cost_estimate":12.5,"raw":{"not":"stored"}}');
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(exists (select 1 from jsonb_array_elements(snapshot->'proposals') entry
    where entry->>'id'=basic::text and entry->>'title'='Walk after lunch' and entry->>'day_date'='2030-03-02'
      and entry->>'location_name' is null and entry->>'body' is null and entry->>'cost_estimate' is null and entry->>'currency' is null),
    'date and title alone are enough');
  perform pg_temp.check_result(exists (select 1 from jsonb_array_elements(snapshot->'proposals') entry
    where entry->>'id'=located::text and entry->>'title'='Group meetup' and entry->>'location_name'='  Belém   Tower  '
      and (entry->>'cost_estimate')::numeric=12.5 and entry->>'currency' is null and not (entry ? 'raw')),
    'location is verbatim and estimate needs no currency');
  perform public.discussion_vote(trip, located, 'adopt');
  perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000002',true);
  perform public.discussion_vote(trip, located, 'adopt');
  perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000003',true);
  perform pg_temp.check_result(public.discussion_vote(trip, located, 'adopt')='adopted', 'simple proposals still require the existing majority');
  snapshot := public.discussion_read(trip);
  perform pg_temp.check_result(exists (select 1 from jsonb_array_elements(snapshot->'items') entry
    where entry->>'title'='Group meetup' and entry->>'location_name'='  Belém   Tower  '
      and (entry->>'simple_proposal')::boolean and (entry->>'lat')::numeric=38.691 and (entry->>'lng')::numeric=-9.216),
    'adopted proposal keeps its title, location and map coordinates separate');
end;
$$;

-- Unified arrangements use the same data for a direct entry and an adopted vote.
set local request.jwt.claim.sub = 'a4000000-0000-4000-8000-000000000001';
do $$
declare
  trip constant uuid := 'b4000000-0000-4000-8000-000000000001';
  direct_id uuid;
  minimal_id uuid;
  vote_id uuid;
  snap jsonb;
  direct_entry constant jsonb := '{"type":"place","title":"Lunch","day_date":"2030-03-01","time":"12:30","simple_proposal":true,"arrangement":true,"location_name":"  Local cafe  ","lat":38.7,"lng":-9.1,"currency":"EUR","as_proposal":false}';
begin
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)', trip,
    direct_entry - 'day_date'), '22023', 'direct arrangement requires a trip day');
  direct_id := public.discussion_add(trip, direct_entry);
  minimal_id := public.discussion_add(trip, '{"type":"place","title":"Free time","day_date":"2030-03-01","simple_proposal":true,"arrangement":true}');
  vote_id := public.discussion_add(trip, direct_entry || '{"title":"Group lunch","as_proposal":true}');
  snap := public.discussion_read(trip);
  perform pg_temp.check_result(exists (select 1 from jsonb_array_elements(snap->'items') e
      where e->>'id' = direct_id::text and e->>'arrangement' = 'true' and e->>'time' = '12:30:00'
        and e->>'location_name' = '  Local cafe  ' and e->>'lat' = '38.7' and e->>'currency' = 'EUR')
    and not exists (select 1 from jsonb_array_elements(snap->'proposals') e where e->>'title' = 'Lunch'),
    'direct arrangement keeps time, label, coordinates and never enters voting');
  perform pg_temp.check_result(exists (select 1 from jsonb_array_elements(snap->'items') e
    where e->>'id' = minimal_id::text and e->>'time' is null and e->>'location_name' is null),
    'a direct arrangement also accepts only the date and title');
  perform pg_temp.check_result(not exists (select 1 from public.items where source_proposal_id = vote_id)
    and exists (select 1 from jsonb_array_elements(snap->'proposals') e where e->>'id' = vote_id::text
      and e->>'time' = '12:30:00' and e->>'arrangement' = 'true'), 'voted arrangement stays out of the itinerary until adopted');
  perform public.discussion_vote(trip, vote_id, 'adopt');
  perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000002',true);
  perform public.discussion_vote(trip, vote_id, 'adopt');
  perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000003',true);
  perform pg_temp.check_result(public.discussion_vote(trip, vote_id, 'adopt')='adopted', 'unified arrangement uses the existing vote threshold');
  perform public.discussion_read(trip);
  snap := public.discussion_read(trip);
  perform pg_temp.check_result((select count(*) from jsonb_array_elements(snap->'items') e
    where e->>'title' = 'Group lunch' and e->>'arrangement' = 'true' and e->>'time' = '12:30:00'
      and e->>'location_name' = '  Local cafe  ' and e->>'lat' = '38.7') = 1,
    'adopted arrangement appears once and keeps time, location and coordinates');
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
  perform pg_temp.expect_error(format('select public.discussion_add(%L,%L::jsonb)', trip, direct_entry),
    '42501', 'nonmember cannot add a direct arrangement');
  perform pg_temp.check_result(not exists (select 1 from public.items where id = direct_id),
    'nonmember cannot read a direct arrangement');
end;
$$;

-- Phase 4c: stock Storage grants can be shared with other buckets. A broad
-- permissive policy must not widen access to this private bucket.
reset role;
create policy tripmate_test_other_storage on storage.objects
  as permissive for all to anon, authenticated using (true) with check (true);

insert into auth.users (id)
select ('aa500000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 4) n;
insert into public.groups (id,title,invite_code) values
  ('bb500000-0000-4000-8000-000000000001','Photo fixture A',repeat('d',32)),
  ('bb500000-0000-4000-8000-000000000002','Photo fixture B',repeat('e',32)),
  ('bb500000-0000-4000-8000-000000000003','Photo fixture planning',repeat('f',31)||'0');
insert into public.members (id,group_id,user_id,display_name) values
  ('cc500000-0000-4000-8000-000000000001','bb500000-0000-4000-8000-000000000001','aa500000-0000-4000-8000-000000000001','Creator'),
  ('cc500000-0000-4000-8000-000000000002','bb500000-0000-4000-8000-000000000001','aa500000-0000-4000-8000-000000000002','Uploader'),
  ('cc500000-0000-4000-8000-000000000003','bb500000-0000-4000-8000-000000000001','aa500000-0000-4000-8000-000000000003','Another member'),
  ('cc500000-0000-4000-8000-000000000004','bb500000-0000-4000-8000-000000000002','aa500000-0000-4000-8000-000000000004','Outside creator'),
  ('cc500000-0000-4000-8000-000000000005','bb500000-0000-4000-8000-000000000003','aa500000-0000-4000-8000-000000000002','Planning member');
insert into public.proposals (id,group_id,member_id,destination,country_code,start_date,end_date) values
  ('dd500000-0000-4000-8000-000000000001','bb500000-0000-4000-8000-000000000001','cc500000-0000-4000-8000-000000000001','Lisbon','PT','2030-04-01','2030-04-03'),
  ('dd500000-0000-4000-8000-000000000002','bb500000-0000-4000-8000-000000000002','cc500000-0000-4000-8000-000000000004','Porto','PT','2030-04-01','2030-04-03');
update public.groups as g
  set creator_member_id = p.member_id, confirmed_proposal_id = p.id, status = 'confirmed', confirmed_at = now()
  from public.proposals as p
  where g.id = p.group_id and g.id in ('bb500000-0000-4000-8000-000000000001','bb500000-0000-4000-8000-000000000002');

select pg_temp.check_result(
  (select not public and file_size_limit = 20971520
    and allowed_mime_types @> array['image/jpeg','image/webp','image/png','image/gif']
    and allowed_mime_types <@ array['image/jpeg','image/webp','image/png','image/gif']
    from storage.buckets where id = 'trip-photos'),
  'trip photos bucket is private with exact byte limit and expected raster formats');

insert into storage.buckets (id,name,public) values ('tripmate-test-other','tripmate-test-other',false);
insert into storage.objects (bucket_id,name) values ('tripmate-test-other','not-a-trip-photo');
set local role authenticated;
set local request.jwt.claim.sub = 'aa500000-0000-4000-8000-000000000002';

do $$
declare
  bucket constant text := 'trip-photos';
  trip constant uuid := 'bb500000-0000-4000-8000-000000000001';
  foreign_trip constant uuid := 'bb500000-0000-4000-8000-000000000002';
  planning_trip constant uuid := 'bb500000-0000-4000-8000-000000000003';
  creator constant uuid := 'cc500000-0000-4000-8000-000000000001';
  uploader constant uuid := 'cc500000-0000-4000-8000-000000000002';
  outsider constant uuid := 'cc500000-0000-4000-8000-000000000004';
  planning_member constant uuid := 'cc500000-0000-4000-8000-000000000005';
  creator_user constant text := 'aa500000-0000-4000-8000-000000000001';
  uploader_user constant text := 'aa500000-0000-4000-8000-000000000002';
  peer_user constant text := 'aa500000-0000-4000-8000-000000000003';
  outsider_user constant text := 'aa500000-0000-4000-8000-000000000004';
  photo_a constant uuid := 'ee500000-0000-4000-8000-000000000001';
  photo_b constant uuid := 'ee500000-0000-4000-8000-000000000002';
  photo_c constant uuid := 'ee500000-0000-4000-8000-000000000003';
  photo_d constant uuid := 'ee500000-0000-4000-8000-000000000004';
  path_a constant text := format('%s/%s/%s.webp',trip,uploader,photo_a);
  path_b constant text := format('%s/%s/%s.jpg',trip,uploader,photo_b);
  path_c constant text := format('%s/%s/%s.jpeg',foreign_trip,outsider,photo_c);
  path_d constant text := format('%s/%s/%s.gif',trip,uploader,photo_d);
  raw_upload constant text := 'insert into storage.objects (bucket_id,name) values (''trip-photos'',%L)';
  raw_metadata constant text := 'insert into public.photos (id,group_id,day_date,uploader_member_id,storage_path,width,height) values (%L,%L,%L,%L,%L,%L,%L)';
  caption_metadata constant text := 'insert into public.photos (id,group_id,day_date,uploader_member_id,storage_path,width,height,caption) values (%L,%L,%L,%L,%L,%L,%L,%L)';
begin
  perform pg_temp.check_result(
    exists (select 1 from storage.objects where bucket_id = 'tripmate-test-other'),
    'trip-photo restrictive policy does not affect unrelated buckets');
  perform pg_temp.expect_error(format(raw_upload,format('%s/%s/%s.webp',foreign_trip,uploader,photo_a)),
    '42501','member cannot upload under a different group');
  perform pg_temp.expect_error(format(raw_upload,format('%s/%s/%s.webp',trip,creator,photo_a)),
    '42501','member cannot upload as a peer');
  perform pg_temp.expect_error(format(raw_upload,format('%s/%s/%s.webp',planning_trip,planning_member,photo_a)),
    '42501','member cannot upload to an unconfirmed trip');
  perform pg_temp.expect_error(format(raw_upload,format('%s/%s/not-a-uuid.webp',trip,uploader)),
    '42501','Storage rejects a malformed photo ID');
  perform pg_temp.expect_error(format(raw_upload,format('%s/%s/%s.svg',trip,uploader,photo_a)),
    '42501','Storage path rejects unapproved extension');
  perform pg_temp.expect_error(format(raw_upload,format('%s/%s/%s.webp/nested',trip,uploader,photo_a)),
    '42501','Storage rejects an extra path segment');
  perform pg_temp.expect_error(format(raw_upload,format('not-a-group/%s/%s.webp',uploader,photo_a)),
    '42501','Storage rejects malformed group without a cast error');
  perform pg_temp.expect_error(format(raw_upload,format('%s/not-a-member/%s.webp',trip,photo_a)),
    '42501','Storage rejects malformed member without a cast error');

  perform pg_temp.expect_error(format(raw_metadata,photo_a,trip,'2030-04-01',uploader,path_a,900,1200),
    '42501','metadata cannot be created before the object');
  insert into storage.objects (bucket_id,name) values (bucket,path_a),(bucket,path_b),(bucket,path_d);
  perform pg_temp.expect_error(format(raw_metadata,photo_a,trip,'2030-03-31',uploader,path_a,900,1200),
    '42501','metadata rejects date before departure');
  perform pg_temp.expect_error(format(raw_metadata,photo_a,trip,'2030-04-04',uploader,path_a,900,1200),
    '42501','metadata rejects date after return');
  perform pg_temp.expect_error(format(raw_metadata,photo_a,trip,'2030-04-01',creator,path_a,900,1200),
    '42501','metadata cannot spoof uploader identity');
  perform pg_temp.expect_error(format(raw_metadata,photo_b,trip,'2030-04-01',uploader,path_a,900,1200),
    '42501','metadata ID must exactly match the object filename');
  perform pg_temp.expect_error(format(raw_metadata,photo_a,trip,'2030-04-01',uploader,path_a,12001,1200),
    '23514','metadata rejects a dimension over 12000px');
  perform pg_temp.expect_error(format(raw_metadata,photo_a,trip,'2030-04-01',uploader,path_a,900,0),
    '23514','metadata rejects a zero dimension');
  perform pg_temp.expect_error(format(caption_metadata,photo_a,trip,'2030-04-01',uploader,path_a,900,1200,repeat('影',81)),
    '23514','metadata rejects an overlong photo caption');
  perform pg_temp.expect_error(format(caption_metadata,photo_a,trip,'2030-04-01',uploader,path_a,900,1200,'    '),
    '23514','metadata rejects a whitespace-only caption');
  insert into public.photos (id,group_id,day_date,uploader_member_id,storage_path,width,height,caption)
    values (photo_a,trip,'2030-04-01',uploader,path_a,900,1200,'梦想照片'),
           (photo_b,trip,'2030-04-03',uploader,path_b,3840,2160,null),
           (photo_d,trip,'2030-04-02',uploader,path_d,860,1000,repeat('影',80));
  perform pg_temp.check_result(
    (select caption is null and width=3840 and height=2160 from public.photos where id=photo_b)
    and (select char_length(caption) = 80 from public.photos where id=photo_d),
    'a photo caption is optional and supports 80 Chinese characters');
  perform pg_temp.check_result(
    (select count(*) from public.photos where group_id = trip) = 3
    and (select count(*) from storage.objects where bucket_id = bucket and name = path_a) = 1,
    'uploader can read metadata and request exact object; both trip boundaries are valid');
  perform pg_temp.expect_error(format('update public.photos set day_date = ''2030-04-02'' where id = %L',photo_a),
    '42501','metadata cannot be moved with UPDATE');
  update storage.objects set name = format('%s/%s/%s.jpg',trip,uploader,photo_a)
    where bucket_id = bucket and name = path_a;
  perform pg_temp.check_result(not found,'Storage rejects renames and overwrites of trip photos even for the uploader');
  update storage.objects set bucket_id = 'tripmate-test-other'
    where bucket_id = bucket and name = path_a;
  perform pg_temp.check_result(not found,'Storage rejects moving a photo out of the private bucket');
  perform pg_temp.expect_error(format(
    'update storage.objects set bucket_id = ''trip-photos'', name = %L where bucket_id = ''tripmate-test-other''',
    format('%s/%s/ee500000-0000-4000-8000-000000000009.jpg',trip,uploader)),
    '42501','Storage rejects moving another object into the private bucket');
  update storage.objects set name = 'still-not-a-trip-photo' where bucket_id = 'tripmate-test-other';
  perform pg_temp.check_result(found,'trip-photo restrictive policies do not prevent unrelated Storage updates');

  perform set_config('request.jwt.claim.sub', peer_user, true);
  perform pg_temp.check_result(
    (select count(*) from public.photos where group_id = trip) = 3
    and (select count(*) from storage.objects where bucket_id = bucket and name = path_b) = 1,
    'same-group peer can list metadata and select the exact object for a signed URL');
  perform pg_temp.check_result((select caption from public.photos where id=photo_a) = '梦想照片',
    'same-group peer can see the caption on that exact photo');
  perform pg_temp.expect_error(format('update public.photos set caption = %L where id = %L', 'spoof', photo_a),
    '42501','peer cannot overwrite a photo caption');
  delete from public.photos where id = photo_a;
  perform pg_temp.check_result(not found,'ordinary peer cannot delete another uploader metadata');
  delete from storage.objects where bucket_id = bucket and name = path_a;
  perform pg_temp.check_result(not found,'ordinary peer cannot delete another uploader object');

  perform set_config('request.jwt.claim.sub', outsider_user, true);
  insert into storage.objects (bucket_id,name) values (bucket,path_c);
  insert into public.photos (id,group_id,day_date,uploader_member_id,storage_path,width,height)
    values (photo_c,foreign_trip,'2030-04-02',outsider,path_c,1000,1000);
  perform pg_temp.check_result(
    not exists (select 1 from public.photos where group_id = trip)
    and not exists (select 1 from storage.objects where bucket_id = bucket and name like trip::text || '/%')
    and not exists (select 1 from storage.objects where bucket_id = bucket and name = path_a),
    'nonmember cannot list photos or select the exact path for signing');
  perform pg_temp.expect_error(format(raw_upload,format('%s/%s/%s.webp',trip,outsider,photo_c)),
    '42501','nonmember cannot upload under claimed group');
  perform pg_temp.expect_error(format(caption_metadata,photo_c,trip,'2030-04-02',outsider,path_c,1000,1000,'fake caption'),
    '42501','nonmember cannot insert metadata or caption for the claimed group');
  delete from public.photos where id = photo_a;
  perform pg_temp.check_result(not found,'another group creator cannot delete metadata across groups');
  delete from storage.objects where bucket_id = bucket and name = path_a;
  perform pg_temp.check_result(not found,'another group creator cannot delete Storage across groups');

  perform set_config('request.jwt.claim.sub', uploader_user, true);
  delete from storage.objects where bucket_id = bucket and name = path_a;
  perform pg_temp.check_result(found,'uploader can delete own Storage object');
  delete from public.photos where id = photo_a;
  perform pg_temp.check_result(found,'uploader can delete own metadata after object');
  perform set_config('request.jwt.claim.sub', creator_user, true);
  delete from storage.objects where bucket_id = bucket and name = path_b;
  perform pg_temp.check_result(found,'group creator can delete another uploader object');
  delete from public.photos where id = photo_b;
  perform pg_temp.check_result(found,'group creator can delete another uploader metadata');
  perform pg_temp.check_result(exists (select 1 from public.photos where id = photo_d),'leave one private fixture for anon test');
end;
$$;

reset role;
set local role anon;
set local request.jwt.claim.sub = '';
select pg_temp.check_result(
  not exists (select 1 from storage.objects where bucket_id = 'trip-photos'),
  'anonymous Storage listing and object lookup are denied even with broad permissive policy');
select pg_temp.expect_error(
  'select id from public.photos','42501','anonymous metadata read denied');
select pg_temp.expect_error(
  'insert into storage.objects (bucket_id,name) values (''trip-photos'',
    ''bb500000-0000-4000-8000-000000000001/cc500000-0000-4000-8000-000000000002/ee500000-0000-4000-8000-000000000005.webp'')',
  '42501','anonymous Storage upload denied even with broad permissive policy');
reset role;

-- Notebook: creator-only renaming and per-member reminder privacy.
set local role anon;
select pg_temp.expect_error('select public.rename_group(null, null)', '42501', 'anon cannot rename');
select pg_temp.expect_error('select public.set_checklist_reminder(null, null, null, null)', '42501', 'anon cannot set reminders');
select pg_temp.expect_error('select * from public.read_checklist_reminders(null)', '42501', 'anon cannot read reminders');
reset role;
set local role authenticated;

do $$
declare
  alice_user constant text := '10000000-0000-4000-8000-000000000001';
  bob_user constant text := '10000000-0000-4000-8000-000000000002';
  outsider_user constant text := '10000000-0000-4000-8000-000000000003';
  other_peer_user constant text := '10000000-0000-4000-8000-000000000004';
  group_a uuid;
  group_b uuid;
  alice uuid;
  bob uuid;
  outsider uuid;
  other_peer uuid;
  item_a uuid;
  item_b uuid;
  invite_before text;
  when_a constant timestamptz := '2035-01-02 09:30:00+08';
  when_b constant timestamptz := '2035-01-02 01:45:00+00';
begin
  perform set_config('request.jwt.claim.sub', outsider_user, true);
  group_b := public.create_group('Unrelated trip', null, 'Outsider');
  outsider := public.my_member(group_b);
  item_b := public.checklist_save(group_b, null, 'Another group item');

  perform set_config('request.jwt.claim.sub', alice_user, true);
  group_a := public.create_group('Original notebook title', null, 'Alice');
  alice := public.my_member(group_a);
  select invite_code into invite_before from public.groups where id = group_a;
  perform set_config('request.jwt.claim.sub', bob_user, true);
  perform public.join_group(invite_before, 'Bob');
  bob := public.my_member(group_a);
  perform set_config('request.jwt.claim.sub', other_peer_user, true);
  perform public.join_group(invite_before, 'Charlie');
  other_peer := public.my_member(group_a);
  perform set_config('request.jwt.claim.sub', alice_user, true);
  perform pg_temp.check_result(public.rename_group(group_a, '  Notebook trip  ') = 'Notebook trip', 'creator can rename own group');
  perform pg_temp.check_result((select title = 'Notebook trip' and invite_code = invite_before
    from public.groups where id = group_a), 'new title persists without changing invitation');
  perform pg_temp.expect_error(format('select public.rename_group(%L,%L)', group_a, '   '),
    '22023', 'blank title rejected');
  perform pg_temp.expect_error(format('select public.rename_group(%L,%L)', group_a, repeat('a', 101)),
    '22023', 'overlength title rejected');

  item_a := public.checklist_save(group_a, null, 'Pack raincoat');
  perform public.set_checklist_reminder(group_a, item_a, when_a, 'self');
  perform pg_temp.check_result((select count(*) = 1 and bool_and(
    owner_member_id = alice and audience = 'self' and remind_at = '2035-01-02 01:30:00+00'::timestamptz)
    from public.read_checklist_reminders(group_a)), 'self reminder visible to owner with correct instant');
  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L)', group_a, item_b, when_a, 'all'),
    '22023', 'cross-group checklist item rejected');
  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L)', group_a, item_a, when_a, 'public'),
    '22023', 'invalid audience rejected');
  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L)', group_a, item_a, 'infinity', 'all'),
    '22023', 'infinite time rejected');

  perform set_config('request.jwt.claim.sub', bob_user, true);
  perform pg_temp.expect_error(format('select public.rename_group(%L,%L)', group_a, 'Stolen title'),
    '42501', 'ordinary member cannot rename');
  perform pg_temp.expect_error(format('update public.groups set title = %L where id = %L', 'Stolen title', group_a),
    '42501', 'direct group update is not permitted');
  perform pg_temp.check_result((select title = 'Notebook trip' from public.groups where id = group_a),
    'group members see the renamed title');
  perform pg_temp.check_result(not exists (select 1 from public.read_checklist_reminders(group_a)) and
    not exists (select 1 from public.checklist_reminders where group_id = group_a),
    'private reminder hidden from fellow member through both read paths');
  perform public.set_checklist_reminder(group_a, item_a, when_b, 'all');
  perform pg_temp.expect_error(format('update public.checklist_reminders set audience = %L where group_id = %L', 'self', group_a),
    '42501', 'direct reminder update is not permitted');

  perform set_config('request.jwt.claim.sub', alice_user, true);
  perform pg_temp.check_result((select count(*) = 2
    and bool_or(owner_member_id = alice and audience = 'self')
    and bool_or(owner_member_id = bob and audience = 'all' and remind_at = when_b)
    from public.read_checklist_reminders(group_a)), 'same item stores separate reminders; all is visible to peers');
  perform public.set_checklist_reminder(group_a, item_a, when_b, 'all');
  perform pg_temp.check_result((select count(*) = 1 and bool_and(audience = 'all' and remind_at = when_b)
    from public.read_checklist_reminders(group_a) where owner_member_id = alice), 'changing reminder updates one row');
  perform public.set_checklist_reminder(group_a, item_a, null, 'self');
  perform pg_temp.check_result((select count(*) = 1 and bool_and(owner_member_id = bob)
    from public.read_checklist_reminders(group_a)), 'clearing own reminder cannot clear a peer reminder');

  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L)', group_a, item_a, when_a, 'members'),
    '22023', 'selected members cannot be empty');
  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L,array[%L,%L]::uuid[])',
    group_a, item_a, when_a, 'members', bob, outsider), '22023', 'every recipient must belong to this group');
  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L,array[%L,null]::uuid[])',
    group_a, item_a, when_a, 'members', bob), '22023', 'null recipient is rejected');
  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L,array[%L]::uuid[])',
    group_a, item_a, when_a, 'self', bob), '22023', 'self reminder cannot add another recipient');
  perform public.set_checklist_reminder(group_a, item_a, when_a, 'members', array[bob,other_peer,bob]);
  perform pg_temp.check_result((select audience = 'members' and cardinality(recipient_member_ids) = 2
    and recipient_member_ids @> array[bob,other_peer] from public.read_checklist_reminders(group_a)
    where owner_member_id = alice), 'author sees a deduplicated multi-member selection even when not selected');

  perform set_config('request.jwt.claim.sub', other_peer_user, true);
  perform pg_temp.check_result(exists (select 1 from public.read_checklist_reminders(group_a) where owner_member_id = alice),
    'each explicitly selected member sees the reminder');
  perform set_config('request.jwt.claim.sub', bob_user, true);
  perform pg_temp.check_result(exists (select 1 from public.read_checklist_reminders(group_a) where owner_member_id = alice),
    'the other explicitly selected member sees the reminder');
  perform public.set_checklist_reminder(group_a, item_a, when_b, 'members', array[alice]);
  perform public.set_checklist_reminder(group_a, item_a, null, 'members');
  perform pg_temp.check_result(exists (select 1 from public.read_checklist_reminders(group_a) where owner_member_id = alice),
    'selected member cannot modify or clear the author’s reminder');

  perform set_config('request.jwt.claim.sub', alice_user, true);
  perform public.set_checklist_reminder(group_a, item_a, when_a, 'members', array[bob]);
  perform set_config('request.jwt.claim.sub', other_peer_user, true);
  perform pg_temp.check_result(not exists (select 1 from public.read_checklist_reminders(group_a)
    where owner_member_id = alice) and not exists (select 1 from public.checklist_reminders where owner_member_id = alice),
    'unselected member sees no reminder through the RPC or table');
  perform set_config('request.jwt.claim.sub', alice_user, true);
  perform public.set_checklist_reminder(group_a, item_a, when_b, 'all');
  perform pg_temp.check_result((select cardinality(recipient_member_ids) = 0
    from public.read_checklist_reminders(group_a) where owner_member_id = alice),
    'changing to everyone removes the explicit recipient list');

  perform set_config('request.jwt.claim.sub', outsider_user, true);
  perform pg_temp.check_result(not exists (select 1 from public.read_checklist_reminders(group_a)) and
    not exists (select 1 from public.checklist_reminders where group_id = group_a),
    'outsider cannot read even group-wide reminders');
  perform pg_temp.expect_error(format('select public.set_checklist_reminder(%L,%L,%L,%L)', group_a, item_a, when_a, 'all'),
    '42501', 'outsider cannot schedule in another group');
  perform pg_temp.expect_error(format('select public.rename_group(%L,%L)', group_a, 'Stolen title'),
    '42501', 'outsider cannot rename');

  perform set_config('request.jwt.claim.sub', alice_user, true);
  perform public.checklist_remove(group_a, item_a);
  perform pg_temp.check_result(not exists (select 1 from public.read_checklist_reminders(group_a)
    where checklist_item_id = item_a), 'deleting a checklist item removes its reminders');
end;
$$;
reset role;

rollback;
